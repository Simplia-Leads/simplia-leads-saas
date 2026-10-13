/** Publica el SPA solo desde un main confirmado y sincronizado con origin. */
import { execFileSync, execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const run = (command) => execSync(command, { stdio: 'inherit' });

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
const html = readFileSync('dist/index.html', 'utf8');
const entry = html.match(/assets\/index-[\w-]+\.js/)?.[0];
if (!entry) throw new Error('El build no contiene el punto de entrada de la aplicación.');
run('npx wrangler deploy');

const response = await fetch(`https://leads.simpliaconsulting.com/?deploy=${Date.now()}`, {
    headers: { 'cache-control': 'no-cache' },
});
if (!response.ok || !(await response.text()).includes(entry)) {
    throw new Error(`El dominio público todavía no sirve el bundle esperado: ${entry}.`);
}
console.log(`Producción verificada: ${git('rev-parse', '--short', 'HEAD')} · ${entry}`);
