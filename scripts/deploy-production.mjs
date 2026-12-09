/** Publica el SPA solo desde un main confirmado y sincronizado con origin. */
import { execFileSync, execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    PRODUCTION_OUT_DIR,
    productionBundleProblems,
    readBuiltBundle,
    readProductionReference,
} from './lib/build-environment.mjs';

// El dominio de la app (docs/operacion/MIGRACION_DOMINIO_SIMPLIALEADS.md).
// leads.simpliaconsulting.com solo redirige: se comprueba el dominio real.
const PRODUCTION_APP_URL = 'https://simplialeads.com';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const run = (command) => execSync(command, { cwd: root, stdio: 'inherit' });

if (git('branch', '--show-current') !== 'main') {
    throw new Error('Producción se despliega únicamente desde main. Integra la rama y haz push primero.');
}
if (git('status', '--porcelain', '-uno')) {
    throw new Error('Hay cambios versionados sin confirmar. Haz commit y push antes del despliegue.');
}
run('git fetch origin main');
if (git('rev-parse', 'HEAD') !== git('rev-parse', 'origin/main')) {
    throw new Error('main local y origin/main no coinciden. Sincronízalos antes del despliegue.');
}

run('npm run check');
// El build de producción nunca sale con la banda de pruebas ni hablando con otro
// Supabase (docs/operacion/ENTORNO_DE_PRUEBAS.md §13).
const bundle = readBuiltBundle(root, PRODUCTION_OUT_DIR);
const problems = productionBundleProblems({ ...bundle, production: readProductionReference(root) });
if (problems.length) throw new Error(`El build no se publica en producción:\n- ${problems.join('\n- ')}`);
const entry = bundle.indexHtml.match(/assets\/index-[\w-]+\.js/)?.[0];
if (!entry) throw new Error('El build no contiene el punto de entrada de la aplicación.');
run('npx wrangler deploy');

const response = await fetch(`${PRODUCTION_APP_URL}/?deploy=${Date.now()}`, {
    headers: { 'cache-control': 'no-cache' },
});
if (!response.ok || !(await response.text()).includes(entry)) {
    throw new Error(`${PRODUCTION_APP_URL} todavía no sirve el bundle esperado: ${entry}.`);
}
console.log(`Producción verificada: ${git('rev-parse', '--short', 'HEAD')} · ${entry} en ${PRODUCTION_APP_URL}`);
