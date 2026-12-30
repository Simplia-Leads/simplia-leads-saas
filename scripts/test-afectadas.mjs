#!/usr/bin/env node
/**
 * Corre solo las pruebas que toca tu cambio (decisión del dueño, 2026-12-29: nunca verificar dos veces lo mismo).
 *
 *   npm run test:afectadas                 contra origin/staging, más lo que no está confirmado
 *   npm run test:afectadas -- --base=main  contra otra rama
 *   npm run test:afectadas -- --listar     qué correría y qué tipo de cambio es, sin correr nada
 *
 * El cambio son los archivos que difieren de la base (`git diff base...HEAD`), los cambiados sin confirmar y los nuevos
 * sin seguimiento. Las pruebas salen de scripts/lib/change-risk.mjs: las que nombran un archivo cambiado, las guardas
 * de migraciones si cambió una, y siempre la regla de capas y la del corredor si cambió código. Las corre
 * scripts/run-tests.mjs. La «Verificación» de GitHub sigue corriendo todas en cada PR: esto es para no esperar en local.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CHANGE_KIND_ADVICE, classifyChange, selectAffectedTests } from "./lib/change-risk.mjs";
import { DEFAULT_TEST_FOLDERS, discoverTestFiles } from "./lib/test-runner.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const option = (name) => args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const unknown = args.filter((arg) => !/^--base=/.test(arg) && arg !== "--listar");
if (unknown.length) throw new Error(`Opción desconocida: ${unknown.join(" ")}. Las opciones están al inicio de scripts/test-afectadas.mjs.`);

const git = (...gitArgs) => execFileSync("git", gitArgs, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const lines = (text) => text.split("\n").map((line) => line.trim()).filter(Boolean);
const base = option("base") ?? "origin/staging";

const changed = [...new Set([
    ...lines(git("diff", "--name-only", `${base}...HEAD`)),
    ...lines(git("diff", "--name-only", "HEAD")),
    ...lines(git("ls-files", "--others", "--exclude-standard")),
])].sort();

const kind = classifyChange(changed);
const tests = discoverTestFiles(root, DEFAULT_TEST_FOLDERS).map((file) => ({ file, text: readFileSync(path.join(root, file), "utf8") }));
const selected = selectAffectedTests({ changed, tests });

console.log(`Cambio contra ${base}: ${changed.length} archivos · tipo «${kind}» · ${selected.length} pruebas afectadas.`);
if (args.includes("--listar")) {
    for (const file of selected) console.log(`  ${file}`);
    console.log(CHANGE_KIND_ADVICE[kind]);
    process.exitCode = 0;
} else if (selected.length === 0) {
    console.log("Ninguna prueba nombra estos archivos.");
    console.log(CHANGE_KIND_ADVICE[kind]);
    process.exitCode = 0;
} else {
    const result = spawnSync(process.execPath, [path.join(root, "scripts", "run-tests.mjs"), `--archivos=${selected.join(",")}`], { cwd: root, stdio: "inherit" });
    console.log(CHANGE_KIND_ADVICE[kind]);
    process.exitCode = result.status ?? 1;
}
