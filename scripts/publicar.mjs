#!/usr/bin/env node
/**
 * Publica en un entorno lo que cambió, y nada más (docs/operacion/ENTORNO_DE_PRUEBAS.md §4, política 12).
 *
 *   node scripts/publicar.mjs --env=pruebas                 qué falta en pruebas, sin escribir nada
 *   node scripts/publicar.mjs --env=pruebas --apply         lo publica, en orden (desde la rama staging)
 *   node scripts/publicar.mjs --env=produccion              qué falta en producción, sin escribir nada
 *   node scripts/publicar.mjs --env=produccion --apply --confirmar-produccion     solo con «a producción» (rama main)
 *   --solo=migraciones,funciones,n8n,app,datos,humo         solo esos pasos
 *
 * Nada va en una lista a mano: cada paso compara lo que se publica con lo que el entorno ya tiene, y lo que ya
 * está no se vuelve a tocar (pedido del dueño, 2026-12-27).
 * - respaldo: con --apply, no escribe sin un respaldo completo de las últimas 26 h (o PITR);
 * - migraciones: las del repo que el entorno no tiene (Management API, solo lectura);
 * - funciones: las que no existen, las que cambian con lo que se publica y aquellas cuyo código, o algo que importan
 *   al correr, entró en la rama después de su último despliegue (scripts/lib/publish-plan.mjs). Cada una con su
 *   verify_jwt (functionDeployPlan) y solo si el entorno tiene los secretos que lee;
 * - n8n: citas y reuniones reciben, encadenados y por el despliegue con guardas, los parches que faltan desde la
 *   versión de git que está viva (probados en memoria antes de escribir); campañas y soporte técnico, sus generadores;
 * - app: en pruebas, si cambió algo que la compila desde el commit que sirve (/version.json); producción la publica
 *   Cloudflare al unir a main, y aquí se comprueba con scripts/deploy-production.mjs;
 * - datos: los pasos de la subida (scripts/lib/release-steps.mjs), cada uno con su ensayo;
 * - humo: la sonda de quién entra como servicio (scripts/ops/probe-service-caller-auth.mjs).
 * Con --apply se detiene en el primer fallo. Nunca imprime una llave: solo nombres, conteos y códigos.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { PRODUCTION, REPO_ROOT, STAGING, loadEnvironment, resolveScriptEnvironment } from "./lib/environment.mjs";
import {
    GLOBAL_FUNCTION_INPUTS,
    PUBLISH_ORDER,
    appInputsChanged,
    chainModuleSource,
    firstReproducingStart,
    functionClosure,
    groupWorkflowPlans,
    packageAffectsApp,
    pendingMigrations,
    pendingPatchFiles,
    probeVerdict,
    requiredSecretsMissing,
    staleFunctions,
} from "./lib/publish-plan.mjs";
import { RELEASE_STEPS, pendingManualSteps, scriptStepArgs, stepIsDone } from "./lib/release-steps.mjs";
import { environmentWorkflowId, fromEnvironment, loadVariant, readVersionedWorkflow, toEnvironment } from "./n8n/environment-variant.mjs";
import { workflowShape } from "./n8n/workflow-shape.mjs";
import { createManagementClient, localFunctionSlugs } from "./pruebas/preparar-proyecto.mjs";
import {
    SERVICE_CALLER_FUNCTIONS,
    deployArgs,
    deployBatches,
    deployMismatches,
    functionDeployPlan,
    functionEnvNames,
    secretPlanFor,
} from "./pruebas/project-setup-plan.mjs";

const BACKUP_MAX_AGE_HOURS = 26;
const PATCHED_WORKFLOWS = Object.freeze(["citas", "reuniones"]);
const GENERATORS = Object.freeze([
    { key: "campanas", script: "scripts/n8n_followup_campaigns_workflow.mjs" },
    { key: "soporte-tecnico", script: "scripts/n8n_technical_support_workflow.mjs" },
]);
const UP_TO_DATE = "Ya está al día";
const DRY_RUN_PLANNED = "[dry-run] No se escribió nada";

class PublishError extends Error {}

// ----------------------------------------------------------------------------------------------------------------
// Argumentos y entorno
// ----------------------------------------------------------------------------------------------------------------

const argv = process.argv.slice(2);
const apply = argv.includes("--apply");
const onlyArgument = argv.find((item) => item.startsWith("--solo="))?.slice("--solo=".length);
const selected = onlyArgument ? onlyArgument.split(",").map((item) => item.trim()).filter(Boolean) : [...PUBLISH_ORDER];
const unknownSteps = selected.filter((step) => !PUBLISH_ORDER.includes(step));
if (unknownSteps.length) {
    console.error(`Pasos desconocidos: ${unknownSteps.join(", ")}. Los pasos son: ${PUBLISH_ORDER.join(", ")}.`);
    process.exit(2);
}
if (!argv.some((item) => item.startsWith("--env="))) {
    console.error("Indica --env=pruebas o --env=produccion.");
    process.exit(2);
}

let environment;
try {
    environment = resolveScriptEnvironment({ writes: apply });
} catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(2);
}
const target = environment.name;
const isProduction = target === PRODUCTION;
const confirmFlags = apply && isProduction ? ["--confirmar-produccion"] : [];
const stagingEnvironment = isProduction ? loadEnvironment(STAGING) : environment;
const productionEnvironment = isProduction ? environment : loadEnvironment(PRODUCTION);
const management = createManagementClient({
    token: stagingEnvironment.managementToken(),
    stagingRef: stagingEnvironment.supabaseRef,
    productionRef: productionEnvironment.supabaseRef,
});
const live = isProduction ? management.production : management.staging;
// El CLI de Supabase: en pruebas con el token de pruebas; en producción, con el login del CLI, como siempre.
const cliEnv = isProduction ? {} : { SUPABASE_ACCESS_TOKEN: stagingEnvironment.managementToken() };

// ----------------------------------------------------------------------------------------------------------------
// Utilidades
// ----------------------------------------------------------------------------------------------------------------

const git = (...args) => execFileSync("git", args, {
    cwd: REPO_ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 256 * 1024 * 1024,
}).trim();
const gitOrNull = (...args) => {
    try {
        return git(...args);
    } catch {
        return null;
    }
};
const readRepoFile = (file) => {
    const full = path.join(REPO_ROOT, file);
    return existsSync(full) ? readFileSync(full, "utf8") : null;
};

const isWindows = process.platform === "win32";
/**
 * Corre un comando del repo. `capture`: devuelve la salida en vez de mostrarla. Las marcas («Nada pendiente.») se
 * leen de `stdout`: los scripts anuncian el entorno por stderr, y esa línea no puede pasar por la última.
 */
const run = (command, args, { env = {}, capture = false } = {}) => {
    const executable = isWindows && (command === "npx" || command === "npm") ? `${command}.cmd` : command;
    const result = spawnSync(executable, args, {
        cwd: REPO_ROOT,
        encoding: "utf8",
        // En Windows, npx y npm son .cmd y necesitan la shell; los argumentos se validan antes.
        shell: executable.endsWith(".cmd"),
        stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
        env: { ...process.env, ...env },
        maxBuffer: 64 * 1024 * 1024,
    });
    const stdout = result.stdout ?? "";
    return { status: result.status ?? 1, stdout, output: `${stdout}${result.stderr ?? ""}` };
};
const runNode = (script, args, options) => run(process.execPath, [script, ...args], options);
const requireSuccess = (result, what) => {
    if (result.status !== 0) throw new PublishError(`${what} terminó con código ${result.status}.`);
};
const lastLines = (text, count = 8) => String(text).split(/\r?\n/).filter((line) => line.trim()).slice(-count);
const indent = (lines) => lines.map((line) => `    ${line}`).join("\n");
const toMillis = (value) => (typeof value === "number" ? value : Date.parse(String(value)));
const formatDate = (millis) => new Date(millis).toISOString().replace("T", " ").slice(0, 16);
const seconds = (started) => `${((Date.now() - started) / 1000).toFixed(0)} s`;

const environmentBranch = isProduction ? "main" : "staging";
const branchRef = `origin/${environmentBranch}`;
const head = git("rev-parse", "HEAD");
// Lo que se publica es HEAD; si no es la rama del entorno (un ensayo desde otra rama), también cuenta lo que
// cambia entre las dos.
const publishingOtherTree = gitOrNull("rev-parse", branchRef) !== head;

// ----------------------------------------------------------------------------------------------------------------
// Respaldo, migraciones y funciones
// ----------------------------------------------------------------------------------------------------------------

const checkBackup = async () => {
    const { backups, pitrEnabled } = await live.backups();
    const latest = backups
        .filter((backup) => backup.status === "COMPLETED")
        .map((backup) => toMillis(backup.insertedAt))
        .filter(Number.isFinite)
        .sort((a, b) => a - b)
        .at(-1);
    const ageHours = latest ? (Date.now() - latest) / 3_600_000 : Infinity;
    console.log(`Respaldo: ${latest ? `el último completo es del ${formatDate(latest)} UTC (hace ${ageHours.toFixed(1)} h)` : "ninguno"}${pitrEnabled ? " · PITR encendido" : ""}`);
    if (ageHours > BACKUP_MAX_AGE_HOURS && !pitrEnabled) {
        return [`No hay un respaldo completo de las últimas ${BACKUP_MAX_AGE_HOURS} h: no se escribe nada sin uno.`];
    }
    return [];
};

const migrationsStep = async () => {
    const local = readdirSync(path.join(REPO_ROOT, "supabase", "migrations"))
        .map((file) => /^(\d+)_.*\.sql$/.exec(file)?.[1])
        .filter(Boolean);
    const plan = pendingMigrations({ local, remote: await live.migrations() });
    if (plan.unknownRemote.length) {
        throw new PublishError(`El entorno tiene ${plan.unknownRemote.length} migración(es) que el repo no: ${plan.unknownRemote.join(", ")}. `
            + "Revisa con `supabase migration list` antes de seguir (CLAUDE.md, «Migraciones»).");
    }
    if (!plan.pending.length) return { pending: [], summary: "al día" };
    console.log(`  ${plan.pending.length} pendiente(s): ${plan.pending.join(", ")}${plan.needsIncludeAll ? " (con --include-all: el entorno ya tiene una más nueva)" : ""}`);
    if (!apply) return { pending: plan.pending, summary: `${plan.pending.length} pendiente(s)` };
    const args = ["supabase", "db", "push", `--remote=${environment.supabaseRef}`, "--yes", "--skip-vault", ...(plan.needsIncludeAll ? ["--include-all"] : [])];
    requireSuccess(run("npx", args, { env: cliEnv }), "supabase db push");
    const after = pendingMigrations({ local, remote: await live.migrations() });
    if (after.pending.length) throw new PublishError(`Después de db push siguen pendientes: ${after.pending.join(", ")}.`);
    return { pending: [], summary: `${plan.pending.length} aplicada(s)` };
};

const functionsStep = async () => {
    const repoSlugs = localFunctionSlugs();
    const [targetFunctions, productionFunctions, stagingFunctions] = await Promise.all([
        live.functions(), management.production.functions(), management.staging.functions(),
    ]);
    const texts = new Map();
    const readCached = (file) => {
        if (!texts.has(file)) texts.set(file, readRepoFile(file));
        return texts.get(file);
    };
    const importsCache = new Map();
    const closures = new Map(repoSlugs.map((slug) => [slug, functionClosure(slug, readCached, importsCache)]));
    const inputsOf = (slug) => [...closures.get(slug), ...GLOBAL_FUNCTION_INPUTS];
    // `git diff --quiet` sale con 1 si hay diferencias: gitOrNull da null.
    const changing = new Set(publishingOtherTree
        ? repoSlugs.filter((slug) => gitOrNull("diff", "--quiet", branchRef, "HEAD", "--", ...inputsOf(slug)) === null)
        : []);
    const lastChange = (slug) => {
        const line = gitOrNull("log", "-1", "--first-parent", "--format=%H%x09%ct", branchRef, "--", ...inputsOf(slug));
        if (!line) return null;
        const [commit, time] = line.split("\t");
        return { commit, time: Number(time) * 1000 };
    };
    const deployed = new Map(targetFunctions.map((fn) => [fn.slug, toMillis(fn.updated_at)]));
    const stale = staleFunctions({ slugs: repoSlugs, deployed, lastChange, changing });
    if (!stale.length) return { pending: [], summary: `al día (${repoSlugs.length} funciones)` };

    for (const item of stale) {
        const detail = item.reason === "cambió"
            ? `${item.commit.slice(0, 8)} del ${formatDate(item.changedAt)}, desplegada el ${formatDate(item.deployedAt)}`
            : item.reason;
        console.log(`  ${item.slug}: ${detail}`);
    }
    const slugs = stale.map((item) => item.slug);
    const readsByFunction = new Map(slugs.map((slug) => [slug, functionEnvNames(closures.get(slug).map(readCached).filter(Boolean))]));
    const missing = requiredSecretsMissing({ readsByFunction, secretNames: await live.secretNames(), planFor: secretPlanFor, environment: target });
    if (missing.length) {
        throw new PublishError(`Faltan secretos en ${environment.label}: `
            + `${missing.map((item) => `${item.name} (lo leen ${item.functions.join(", ")})`).join("; ")}. Cárgalos antes de desplegar.`);
    }
    const plan = functionDeployPlan({ localSlugs: slugs, repoSlugs, productionFunctions, stagingFunctions, serviceCallers: SERVICE_CALLER_FUNCTIONS });
    if (plan.problems.length) throw new PublishError(plan.problems.join("\n"));
    if (!apply) return { pending: slugs, summary: `${slugs.length} por desplegar` };

    for (const batch of deployBatches(plan.deploys)) {
        requireSuccess(run("npx", deployArgs(batch, environment.supabaseRef, { jobs: 4 }), { env: cliEnv }), "supabase functions deploy");
    }
    const mismatches = deployMismatches(plan.deploys, await live.functions());
    if (mismatches.length) throw new PublishError(`verify_jwt no quedó como se pidió:\n${mismatches.join("\n")}`);
    return { pending: [], summary: `${slugs.length} desplegada(s)` };
};

// ----------------------------------------------------------------------------------------------------------------
// n8n
// ----------------------------------------------------------------------------------------------------------------

const n8nApi = async (suffix) => {
    const response = await fetch(`${environment.n8nBaseUrl}/api/v1${suffix}`, { headers: { "X-N8N-API-KEY": environment.n8nApiKey() } });
    const body = await response.text();
    if (!response.ok) throw new PublishError(`n8n GET ${suffix}: HTTP ${response.status}`);
    return JSON.parse(body);
};

const clone = (value) => JSON.parse(JSON.stringify(value));

/** Lo vivo de un flujo + la cadena, en la forma del entorno, contra lo versionado: lo que exige n8n_guarded_deploy.mjs. */
const chainReproduces = (key, live, variant, patches) => {
    try {
        let workflow = fromEnvironment(clone(live), variant, key);
        for (const patch of patches) workflow = patch(workflow);
        return workflowShape(toEnvironment(workflow, variant, key)) === workflowShape(toEnvironment(readVersionedWorkflow(key), variant, key));
    } catch {
        return false;
    }
};

/** El commit más nuevo en el que el flujo versionado es lo que está vivo. */
const liveBaseCommit = (key, live, variant) => {
    const file = `n8n/workflows/${key}.json`;
    const liveShape = workflowShape(live);
    for (const commit of (gitOrNull("log", "--format=%H", "HEAD", "--", file) ?? "").split("\n").filter(Boolean)) {
        const text = gitOrNull("show", `${commit}:${file}`);
        if (text !== null && workflowShape(toEnvironment(JSON.parse(text), variant, key)) === liveShape) return commit;
    }
    return null;
};

const patchModule = async (file) => (await import(pathToFileURL(path.join(REPO_ROOT, file)).href)).patchWorkflow;

/**
 * Los parches que faltan en citas y en reuniones, ya probados en memoria. Cada flujo parte de su propia versión
 * viva: si una corrida anterior escribió uno y falló en el otro, la siguiente retoma solo lo que falta (lo señaló
 * Codex en el PR #161). Devuelve `[{ key, base, files }]`, solo de los flujos atrasados.
 */
const pendingN8nPatches = async (variant) => {
    const plans = [];
    for (const key of PATCHED_WORKFLOWS) {
        const live = await n8nApi(`/workflows/${environmentWorkflowId(variant, key)}`);
        if (chainReproduces(key, live, variant, [])) continue;
        const base = liveBaseCommit(key, live, variant);
        if (!base) {
            throw new PublishError(`${key} vivo no es ninguna versión de git: alguien lo cambió a mano. `
                + "Revísalo antes de publicar (n8n_guarded_deploy.mjs, «lo vivo + el parche no da lo versionado»).");
        }
        const added = (gitOrNull("diff", "--name-only", "--diff-filter=A", base, "HEAD", "--", "scripts") ?? "")
            .split("\n").filter(Boolean)
            .map((file) => ({
                file,
                time: Number(gitOrNull("log", "-1", "--diff-filter=A", "--format=%ct", "HEAD", "--", file) ?? 0),
                source: readRepoFile(file),
            }));
        const candidates = pendingPatchFiles(added);
        const modules = await Promise.all(candidates.map(patchModule));
        const start = firstReproducingStart(modules, (chain) => chainReproduces(key, live, variant, chain));
        if (start < 0) {
            throw new PublishError(`${key}: desde su versión viva (${base.slice(0, 8)}), ningún orden de los parches nuevos `
                + `(${candidates.join(", ") || "ninguno"}) da lo versionado. Revísalo a mano.`);
        }
        plans.push({ key, base, files: candidates.slice(start) });
    }
    return plans;
};

const describeGroup = (group) => `${group.keys.join(" y ")}: ${group.files.length} parche(s) desde `
    + group.bases.map((base) => base.slice(0, 8)).join(" y ");

const generatorState = (generator) => {
    const result = runNode(generator.script, [`--env=${target}`], { capture: true });
    if (result.status === 0 && result.output.includes(UP_TO_DATE)) return { state: "al día" };
    if (result.status === 0 && result.output.includes(DRY_RUN_PLANNED)) return { state: "pendiente", output: result.stdout };
    throw new PublishError(`${generator.script} no aceptó lo vivo (código ${result.status}):\n${indent(lastLines(result.output))}`);
};

const n8nStep = async () => {
    const variant = loadVariant(environment);
    const groups = groupWorkflowPlans(await pendingN8nPatches(variant));
    const generators = GENERATORS.map((generator) => ({ ...generator, ...generatorState(generator) }));
    const pending = [
        ...groups.map(describeGroup),
        ...generators.filter((generator) => generator.state !== "al día").map((generator) => `${generator.key}: su generador tiene cambios`),
    ];
    if (!groups.length) console.log(`  ${PATCHED_WORKFLOWS.join(" y ")}: al día`);
    for (const group of groups) {
        console.log(`  ${group.keys.join(" y ")}: faltan ${group.files.length} parche(s), probados en memoria`);
        for (const file of group.files) console.log(`    ${file}`);
    }
    for (const generator of generators) {
        console.log(`  ${generator.key}: ${generator.state}`);
        if (generator.output) console.log(indent(lastLines(generator.output, 6)));
    }
    if (!pending.length) return { pending: [], summary: "al día" };
    if (!apply) return { pending, summary: pending.join("; ") };

    for (const group of groups) {
        let patchFile = path.join(REPO_ROOT, group.files[0]);
        let tempDir = null;
        if (group.files.length > 1) {
            tempDir = mkdtempSync(path.join(os.tmpdir(), "simplia-publicar-"));
            patchFile = path.join(tempDir, "cadena-de-parches.mjs");
            writeFileSync(patchFile, chainModuleSource(group.files.map((file) => pathToFileURL(path.join(REPO_ROOT, file)).href)), "utf8");
        }
        try {
            requireSuccess(runNode("scripts/n8n_guarded_deploy.mjs", [
                `--patch=${patchFile}`, `--solo=${group.keys.join(",")}`, `--env=${target}`, "--apply", ...confirmFlags,
            ]), "n8n_guarded_deploy");
        } finally {
            if (tempDir) rmSync(tempDir, { recursive: true, force: true });
        }
    }
    if (groups.length) {
        const left = await pendingN8nPatches(variant);
        if (left.length) throw new PublishError(`${left.map((plan) => plan.key).join(" y ")} siguen sin quedar como lo versionado.`);
    }
    for (const generator of generators.filter((item) => item.state !== "al día")) {
        requireSuccess(runNode(generator.script, [`--env=${target}`, "--apply", ...confirmFlags]), generator.script);
        if (generatorState(generator).state !== "al día") throw new PublishError(`${generator.key} no quedó al día.`);
    }
    requireSuccess(run("npm", ["run", "verify:n8n", "--", `--env=${target}`]), "verify:n8n");
    if (isProduction) {
        console.log("  Producción cambió en n8n: exporta (node scripts/n8n_export_workflows.mjs) y abre el PR con el resultado.");
    }
    return { pending: [], summary: "aplicado y verificado" };
};

// ----------------------------------------------------------------------------------------------------------------
// App
// ----------------------------------------------------------------------------------------------------------------

const appChangesSince = (commit) => {
    const changedFiles = git("diff", "--name-only", commit, "HEAD").split("\n").filter(Boolean);
    const packageBefore = gitOrNull("show", `${commit}:package.json`);
    const packageChanged = changedFiles.includes("package.json")
        && packageAffectsApp(packageBefore ? JSON.parse(packageBefore) : null, JSON.parse(readRepoFile("package.json")));
    return appInputsChanged({ changedFiles, environment: target, packageChanged });
};

const servedCommit = async () => {
    const response = await fetch(`${environment.appBaseUrl}/version.json`, { cache: "no-store" });
    if (!response.ok) return null;
    try {
        return String((await response.json()).commit ?? "") || null;
    } catch {
        return null;
    }
};

const appStep = async () => {
    if (isProduction) {
        const changes = publishingOtherTree ? appChangesSince(branchRef) : [];
        if (!apply) {
            return changes.length
                ? { pending: ["app"], summary: `cambia con lo que se publica (${changes.length} archivo(s)); Cloudflare la publica al unir a main` }
                : { pending: [], summary: "sin cambios en lo que se publica; con --apply se comprueba lo que sirve Cloudflare" };
        }
        requireSuccess(runNode("scripts/deploy-production.mjs", []), "deploy-production.mjs (comprobación)");
        return { pending: [], summary: "producción sirve este commit" };
    }
    const served = await servedCommit();
    if (served && gitOrNull("cat-file", "-e", `${served}^{commit}`) === null) {
        throw new PublishError(`${environment.appBaseUrl} sirve ${served.slice(0, 8)}, que no está en este repo: haz git fetch.`);
    }
    const changes = served ? appChangesSince(served) : ["(sin /version.json)"];
    if (!changes.length) return { pending: [], summary: `al día (sirve ${served.slice(0, 8)})` };
    console.log(`  sirve ${served ? served.slice(0, 8) : "algo sin versión"}; cambiaron ${changes.length} archivo(s) que la compilan: ${changes.slice(0, 6).join(", ")}${changes.length > 6 ? "…" : ""}`);
    if (!apply) return { pending: ["app"], summary: "por publicar" };
    requireSuccess(run("npm", ["run", "deploy:staging"]), "deploy:staging");
    const after = await servedCommit();
    if (after !== head) throw new PublishError(`${environment.appBaseUrl}/version.json dice ${after}, no ${head}.`);
    return { pending: [], summary: `publicada (${head.slice(0, 8)})` };
};

// ----------------------------------------------------------------------------------------------------------------
// Datos y humo
// ----------------------------------------------------------------------------------------------------------------

const dryRunStep = (step) => {
    const [script, ...args] = scriptStepArgs(step, target);
    return runNode(script, args, { capture: true });
};

const dataStep = async ({ migrationsPending }) => {
    const pending = [];
    for (const step of RELEASE_STEPS.filter((item) => item.kind === "script")) {
        if (migrationsPending) {
            console.log(`  ${step.id}: se ensaya después de las migraciones`);
            pending.push(step.id);
            continue;
        }
        const dryRun = dryRunStep(step);
        if (dryRun.status !== 0) throw new PublishError(`El ensayo de ${step.script} falló (código ${dryRun.status}):\n${indent(lastLines(dryRun.output))}`);
        if (stepIsDone(dryRun.stdout)) {
            console.log(`  ${step.id}: al día`);
            continue;
        }
        console.log(`  ${step.id}: pendiente — ${step.title}`);
        console.log(indent(lastLines(dryRun.stdout, 10)));
        if (!apply) {
            pending.push(step.id);
            continue;
        }
        const [script, ...args] = scriptStepArgs(step, target, { apply: true });
        requireSuccess(runNode(script, args), step.script);
        if (!stepIsDone(dryRunStep(step).stdout)) throw new PublishError(`${step.id}: después de aplicar, su ensayo todavía tiene pendientes.`);
    }
    for (const step of pendingManualSteps(target)) {
        console.log(`  a mano${step.blocking ? " (antes de dar la subida por terminada)" : ""}: ${step.title}`);
    }
    return { pending, summary: pending.length ? `${pending.length} paso(s) de datos pendiente(s)` : "al día" };
};

const smokeStep = async () => {
    const result = runNode("scripts/ops/probe-service-caller-auth.mjs", [`--env=${target}`], { capture: true });
    if (result.status === 0) return { pending: [], summary: "la sonda pasó" };
    // En una auditoría, una función de los cron que el entorno todavía no tiene responde 404: la sonda la comprueba al
    // desplegarla. Con --apply ya se desplegó en el paso de funciones, así que ahí un 404 sí es una falla.
    const liveSlugs = new Set((await live.functions()).map((fn) => fn.slug));
    const notDeployed = apply ? new Set() : new Set(SERVICE_CALLER_FUNCTIONS.filter((slug) => !liveSlugs.has(slug)));
    const verdict = probeVerdict(result.output, notDeployed);
    if (!verdict.complete) {
        throw new PublishError(`La sonda de quién entra como servicio no terminó:\n${indent([...verdict.failures, ...lastLines(result.output, 8)])}`);
    }
    if (verdict.failures.length || !verdict.failed) {
        const shown = verdict.failures.length ? verdict.failures : lastLines(result.output, 12);
        throw new PublishError(`La sonda de quién entra como servicio falló:\n${indent(shown)}`);
    }
    return { pending: [], summary: `la sonda pasó; ${verdict.waiting.join(", ")} se comprueba(n) al desplegar` };
};

// ----------------------------------------------------------------------------------------------------------------
// Principal
// ----------------------------------------------------------------------------------------------------------------

const STEP_TITLES = Object.freeze({
    migraciones: "Migraciones", funciones: "Funciones", n8n: "n8n", app: "App", datos: "Datos", humo: "Humo",
});

const main = async () => {
    const started = Date.now();
    const branch = gitOrNull("branch", "--show-current") || "sin rama";
    console.log(`${apply ? "PUBLICANDO" : "AUDITORÍA (no escribe nada; con --apply publica)"} · ${environment.label}`);
    console.log(`Se publica ${head.slice(0, 8)} (${branch})${publishingOtherTree ? `, distinto de ${branchRef}: cuenta también lo que cambia entre los dos` : ""}.\n`);

    const backupProblems = await checkBackup();
    if (apply && backupProblems.length) throw new PublishError(backupProblems.join("\n"));
    for (const problem of backupProblems) console.log(`  Aviso: ${problem}`);

    const results = [];
    let migrationsPending = false;
    for (const step of PUBLISH_ORDER.filter((item) => selected.includes(item))) {
        const stepStarted = Date.now();
        console.log(`\n== ${STEP_TITLES[step]} ==`);
        let result;
        if (step === "migraciones") {
            result = await migrationsStep();
            migrationsPending = result.pending.length > 0;
        } else if (step === "funciones") result = await functionsStep();
        else if (step === "n8n") result = await n8nStep();
        else if (step === "app") result = await appStep();
        else if (step === "datos") result = await dataStep({ migrationsPending });
        else result = await smokeStep();
        results.push({ step, ...result, time: seconds(stepStarted) });
        console.log(`  → ${result.summary} (${seconds(stepStarted)})`);
    }

    console.log(`\n== Resumen (${seconds(started)}) ==`);
    for (const { step, summary, time } of results) console.log(`  ${STEP_TITLES[step].padEnd(12)} ${summary} · ${time}`);
    const pendingCount = results.reduce((total, item) => total + item.pending.length, 0);
    // Con --solo, «ya tiene todo» vale solo para los pasos que se miraron.
    const checkedScope = results.length < PUBLISH_ORDER.length
        ? ` en ${results.map(({ step }) => STEP_TITLES[step].toLowerCase()).join(", ")}`
        : "";
    if (!apply) {
        console.log(pendingCount
            ? `\nPendiente en ${environment.label}. Para publicarlo: node scripts/publicar.mjs --env=${target} --apply${isProduction ? " --confirmar-produccion" : ""}`
            : `\n${environment.label} ya tiene todo lo de ${head.slice(0, 8)}${checkedScope}.`);
    }
};

main().catch((error) => {
    console.error(`\nDETENIDO: ${error instanceof Error ? error.message : String(error)}`);
    // Sin process.exit(): en Windows, Node 24 puede abortar al salir con conexiones de fetch cerrándose.
    process.exitCode = 1;
});
