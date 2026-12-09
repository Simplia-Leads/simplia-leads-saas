/**
 * Publica la app de PRUEBAS: Worker `simplia-leads-saas-pruebas` en su dominio
 * de `wrangler.staging.jsonc` (docs/operacion/ENTORNO_DE_PRUEBAS.md §13).
 *
 *   npm run deploy:staging               compila, revisa y publica
 *   npm run deploy:staging -- --dry-run  compila y revisa, sin publicar
 *
 * Reglas:
 * - nunca toca producción: compila en dist-staging/ y publica con
 *   `wrangler deploy --config wrangler.staging.jsonc`;
 * - solo publica un commit que contiene origin/main: pruebas nunca corre una
 *   rama que no tenga lo que ya está en producción (política 1 del plan);
 * - sin cambios versionados sin confirmar: lo publicado es exactamente un commit;
 * - pasa por `npm run check`, igual que producción;
 * - anota el commit en /version.json y en la versión del Worker (--tag, --message).
 */
import { execFileSync, execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";
import {
    STAGING_MODE,
    STAGING_OUT_DIR,
    STAGING_ROBOTS_TXT,
    STAGING_WRANGLER_CONFIG,
    parseJsonc,
    readBuiltBundle,
    readProductionReference,
    stagingAppUrlFromWrangler,
    stagingBundleProblems,
    supabaseHostOf,
} from "./lib/build-environment.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dryRun = process.argv.includes("--dry-run");
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
const run = (command) => execSync(command, { cwd: root, stdio: "inherit" });

if (git("status", "--porcelain", "-uno")) {
    if (!dryRun) throw new Error("Hay cambios versionados sin confirmar. Pruebas publica exactamente un commit: haz commit primero.");
    console.warn("Aviso: hay cambios sin confirmar. El ensayo los compila, pero así no se podría publicar.");
}
run("git fetch origin main");
try {
    execFileSync("git", ["merge-base", "--is-ancestor", "origin/main", "HEAD"], { cwd: root, stdio: "ignore" });
} catch {
    throw new Error(
        "Esta rama no contiene origin/main: pruebas nunca corre algo que no tenga lo que ya está en producción. Integra main primero (git merge origin/main).",
    );
}

const commit = git("rev-parse", "HEAD");
const shortCommit = git("rev-parse", "--short", "HEAD");
const branch = git("branch", "--show-current") || "sin-rama";

run("npm run check");
run("npm run build:staging");

const stagingHost = supabaseHostOf(loadEnv(STAGING_MODE, root, "VITE_").VITE_SUPABASE_URL);
const problems = stagingBundleProblems({
    ...readBuiltBundle(root, STAGING_OUT_DIR),
    stagingHost,
    production: readProductionReference(root),
});
if (problems.length) throw new Error(`El build de pruebas no se publica:\n- ${problems.join("\n- ")}`);

writeFileSync(
    path.join(root, STAGING_OUT_DIR, "version.json"),
    `${JSON.stringify({ commit, branch, builtAt: new Date().toISOString() }, null, 2)}\n`,
);

const appUrl = stagingAppUrlFromWrangler(parseJsonc(readFileSync(path.join(root, STAGING_WRANGLER_CONFIG), "utf8")));
const label = `${branch.replace(/[^\w./-]/g, "_")} ${commit}`;
const deploy = `npx wrangler deploy --config ${STAGING_WRANGLER_CONFIG} --tag ${shortCommit} --message "${label}"`;

if (dryRun) {
    run(`${deploy} --dry-run`);
    console.log(`Ensayo correcto: ${shortCommit} (${branch}) se publicaría en ${appUrl}. No se publicó nada.`);
    process.exit(0);
}

run(deploy);

const fetchFresh = async (url) => {
    const response = await fetch(`${url}?deploy=${Date.now()}`, { headers: { "cache-control": "no-cache" } });
    return { ok: response.ok, text: await response.text() };
};
const served = await fetchFresh(`${appUrl}/version.json`);
if (!served.ok || !served.text.includes(commit)) {
    throw new Error(
        `${appUrl} todavía no sirve ${shortCommit}. Si es la primera publicación, el certificado del dominio puede tardar unos minutos: vuelve a abrir ${appUrl}/version.json.`,
    );
}
const robots = await fetchFresh(`${appUrl}/robots.txt`);
if (!robots.ok || robots.text !== STAGING_ROBOTS_TXT) {
    throw new Error(`${appUrl}/robots.txt no es el de pruebas: los buscadores podrían indexarla.`);
}
console.log(`Pruebas verificada: ${shortCommit} (${branch}) en ${appUrl}`);
