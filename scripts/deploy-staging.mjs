/**
 * Publica la app de PRUEBAS: Worker `simplia-leads-saas-pruebas` en su dominio
 * de `wrangler.staging.jsonc` (docs/operacion/ENTORNO_DE_PRUEBAS.md §13).
 *
 *   npm run deploy:staging                  compila, revisa y publica
 *   npm run deploy:staging -- --dry-run     compila y revisa, sin publicar
 *   npm run deploy:staging -- --verificar   corre la verificación aquí aunque GitHub ya la haya aprobado
 *
 * Reglas:
 * - nunca toca producción: compila en dist-staging/ y publica con
 *   `wrangler deploy --config wrangler.staging.jsonc`;
 * - solo publica desde la rama `staging`, sin cambios sin confirmar, igual a
 *   origin/staging y conteniendo origin/main: lo publicado es exactamente un
 *   commit que está en GitHub, y pruebas nunca corre algo sin lo que ya está en
 *   producción (política 1 del plan; regla única en scripts/lib/environment.mjs);
 * - pasa por la verificación completa: si la «Verificación» de GitHub ya aprobó exactamente este código (el PR
 *   que se acaba de unir), no la repite (scripts/lib/ci-verified.mjs); si no, corre `npm run check:sin-build`
 *   aquí. La compilación de producción de `npm run check` sobra en pruebas: después se compila la de pruebas;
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
    waitForServed,
} from "./lib/build-environment.mjs";
import { branchProblems, readGitState, STAGING } from "./lib/environment.mjs";
import { ciCoverageCandidates, findCiVerification } from "./lib/ci-verified.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dryRun = process.argv.includes("--dry-run");
const forceCheck = process.argv.includes("--verificar");
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
const run = (command) => execSync(command, { cwd: root, stdio: "inherit" });

const branchIssues = branchProblems(STAGING, readGitState(STAGING, root));
if (branchIssues.length) {
    if (!dryRun) throw new Error(`Pruebas no se publica:\n- ${branchIssues.join("\n- ")}`);
    console.warn(`Aviso: así no se podría publicar (el ensayo sigue):\n- ${branchIssues.join("\n- ")}`);
}

const commit = git("rev-parse", "HEAD");
const shortCommit = git("rev-parse", "--short", "HEAD");
const branch = git("branch", "--show-current") || "sin-rama";

const ciVerification = () => {
    if (forceCheck) return { reason: "se pidió --verificar" };
    const treeOf = (rev) => git("rev-parse", `${rev}^{tree}`);
    const isAncestor = (ancestor, descendant) => {
        try {
            execFileSync("git", ["merge-base", "--is-ancestor", ancestor, descendant], { cwd: root, stdio: "ignore" });
            return true;
        } catch {
            return false;
        }
    };
    const candidates = ciCoverageCandidates({
        head: commit,
        headTree: treeOf("HEAD"),
        parents: git("rev-list", "--parents", "-n", "1", "HEAD").split(/\s+/).slice(1),
        treeOf,
        isAncestor,
    });
    const runGh = (ghArgs) => execFileSync("gh", ghArgs, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    return findCiVerification({ candidates, runGh });
};

const verified = ciVerification();
if (verified.runId) {
    console.log(`La «Verificación» de GitHub ya aprobó este mismo código (${verified.sha.slice(0, 8)}, ejecución ${verified.runId}): no se repite aquí.`);
} else {
    console.log(`Se verifica aquí: ${verified.reason}.`);
    run("npm run check:sin-build");
}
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

const fetchText = async (url) => {
    const response = await fetch(`${url}?deploy=${Date.now()}`, { headers: { "cache-control": "no-cache" } });
    return { ok: response.ok, text: await response.text() };
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// Hasta 3 minutos: la primera publicación crea el dominio y el DNS tarda en resolverlo.
const served = await waitForServed({ url: `${appUrl}/version.json`, accept: (text) => text.includes(commit), fetchText, sleep });
if (!served.ok) {
    const cause = served.error ? ` (${served.error.cause?.code ?? served.error.message})` : "";
    throw new Error(
        `El Worker se publicó, pero ${appUrl} todavía no sirve ${shortCommit}${cause}. Si es la primera publicación, el DNS`
        + ` o el certificado del dominio pueden tardar más: abre ${appUrl}/version.json en unos minutos. En Windows, una`
        + " consulta fallida queda en la caché del sistema: ipconfig /flushdns.",
    );
}
const robots = await waitForServed({ url: `${appUrl}/robots.txt`, accept: (text) => text === STAGING_ROBOTS_TXT, fetchText, sleep, attempts: 3 });
if (!robots.ok) {
    throw new Error(`${appUrl}/robots.txt no es el de pruebas: los buscadores podrían indexarla.`);
}
console.log(`Pruebas verificada: ${shortCommit} (${branch}) en ${appUrl}`);
