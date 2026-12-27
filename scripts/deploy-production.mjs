/**
 * Comprueba que producción sirve exactamente `main`; con `--publicar`, además la publica.
 *
 *   npm run deploy:prod                       comprueba (lo normal: Cloudflare ya publicó al unir)
 *   npm run deploy:prod -- --publicar         publica con wrangler y comprueba (si Cloudflare falló)
 *   npm run deploy:prod -- --verificar        corre las pruebas aquí aunque GitHub ya las haya pasado
 *
 * Cloudflare Workers Builds publica `main` ~4 min después de cada merge (docs/operacion/CICLO_DE_CAMBIOS_Y_PUBLICACIONES.md
 * §5). Hasta el 2026-12-27 este script corría `npm run check` completo (~6 min) y volvía a publicar. Ahora:
 *   1. solo desde `main`, sin cambios e igual a origin/main;
 *   2. si GitHub ya verificó ese mismo árbol (scripts/lib/ci-verified.mjs), no repite las pruebas;
 *   3. compila (~35 s) y revisa el bundle, como siempre;
 *   4. espera hasta que simplialeads.com sirva la misma marca (`assets/index-<hash>.js`). El build es determinista:
 *      el 2026-12-27, `main` compilado aquí dio `index-C3mC5dPg.js`, el mismo que servía Cloudflare.
 */
import { execFileSync, execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    PRODUCTION_OUT_DIR,
    productionBundleProblems,
    readBuiltBundle,
    readProductionReference,
} from './lib/build-environment.mjs';
import { findHeadVerification, ghRunner, gitCoverageFunctions } from './lib/ci-verified.mjs';

// El dominio de la app (docs/operacion/MIGRACION_DOMINIO_SIMPLIALEADS.md).
// leads.simpliaconsulting.com solo redirige: se comprueba el dominio real.
const PRODUCTION_APP_URL = 'https://simplialeads.com';
// Cloudflare tarda ~4 min en publicar después del merge; 12 min cubren un build lento sin esperar para siempre.
const SERVE_WAIT_MS = 12 * 60 * 1000;
const SERVE_POLL_MS = 15 * 1000;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const publish = process.argv.includes('--publicar');
const forceCheck = process.argv.includes('--verificar');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const run = (command) => execSync(command, { cwd: root, stdio: 'inherit' });

if (git('branch', '--show-current') !== 'main') {
    throw new Error('Producción se despliega únicamente desde main. Integra la rama y haz push primero.');
}
if (git('status', '--porcelain', '-uno')) {
    throw new Error('Hay cambios versionados sin confirmar. Haz commit y push antes del despliegue.');
}
run('git fetch origin main');
const commit = git('rev-parse', 'HEAD');
if (commit !== git('rev-parse', 'origin/main')) {
    throw new Error('main local y origin/main no coinciden. Sincronízalos antes del despliegue.');
}

const verified = forceCheck
    ? { reason: 'se pidió --verificar' }
    : findHeadVerification({ head: commit, functions: gitCoverageFunctions(root), runGh: ghRunner(root) });
if (verified.runId) {
    console.log(`La «Verificación» de GitHub ya aprobó este mismo código (${verified.sha.slice(0, 8)}, ejecución ${verified.runId}): no se repite aquí.`);
} else {
    console.log(`Se verifica aquí: ${verified.reason}.`);
    run('npm run check:sin-build');
}
run('npm run build');
// El build de producción nunca sale con la banda de pruebas ni hablando con otro
// Supabase (docs/operacion/ENTORNO_DE_PRUEBAS.md §13).
const bundle = readBuiltBundle(root, PRODUCTION_OUT_DIR);
const problems = productionBundleProblems({ ...bundle, production: readProductionReference(root) });
if (problems.length) throw new Error(`El build no se publica en producción:\n- ${problems.join('\n- ')}`);
const entry = bundle.indexHtml.match(/assets\/index-[\w-]+\.js/)?.[0];
if (!entry) throw new Error('El build no contiene el punto de entrada de la aplicación.');
if (publish) run('npx wrangler deploy');

const servedEntry = async () => {
    const response = await fetch(`${PRODUCTION_APP_URL}/?deploy=${Date.now()}`, { headers: { 'cache-control': 'no-cache' } });
    if (!response.ok) return `HTTP ${response.status}`;
    return (await response.text()).match(/assets\/index-[\w-]+\.js/)?.[0] ?? 'sin punto de entrada';
};
const deadline = Date.now() + SERVE_WAIT_MS;
let served = await servedEntry();
while (served !== entry && Date.now() < deadline) {
    console.log(`${PRODUCTION_APP_URL} sirve ${served}; se espera ${entry} (Cloudflare publica ~4 min después del merge)…`);
    await new Promise((resolve) => setTimeout(resolve, SERVE_POLL_MS));
    served = await servedEntry();
}
if (served !== entry) {
    throw new Error(
        `${PRODUCTION_APP_URL} sigue sirviendo ${served}, no ${entry}. Revisa el despliegue en Cloudflare (Workers →`
        + ' simplia-leads-saas → Deployments); si falló, `npm run deploy:prod -- --publicar` publica desde aquí.',
    );
}
console.log(`Producción verificada: ${git('rev-parse', '--short', 'HEAD')} · ${entry} en ${PRODUCTION_APP_URL}`);
