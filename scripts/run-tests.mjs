#!/usr/bin/env node
/**
 * Corre las pruebas en paralelo: cada archivo en su propio proceso, hasta 4 a la vez, la más larga primero.
 *
 *   node scripts/run-tests.mjs                          todas las de tests/ (npm run test:unit)
 *   node scripts/run-tests.mjs --carpeta=tests/domain   solo esa carpeta (npm run test:domain y las demás)
 *   node scripts/run-tests.mjs --parte=1/2              una de dos partes de duración parecida (GitHub)
 *   node scripts/run-tests.mjs --archivos=a,b           solo esas pruebas (npm run test:afectadas las elige)
 *   node scripts/run-tests.mjs --listar                 qué correría, sin correr nada
 *   node scripts/run-tests.mjs --guardar-tiempos        todas, y reescribe tests/tiempos.json (npm run test:tiempos)
 *   --concurrencia=N (o TEST_CONCURRENCY) cambia cuántas a la vez.
 *
 * Encuentra las pruebas solo: todo `*.test.mjs` bajo `tests/`, sin listas en `package.json` (scripts/lib/test-runner.mjs
 * cuenta por qué). Cada archivo es independiente (PGlite en memoria, carpetas de `mkdtemp`); la salida de cada uno se
 * imprime entera al terminar, sin mezclarse. El reparto de `--parte` y el orden salen de tests/tiempos.json, así que
 * son iguales en cada máquina. Termina con código 1 si alguna falla, y las corre todas para mostrar cada falla de una vez.
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
    DEFAULT_TEST_FOLDERS,
    TIMINGS_FILE,
    discoverTestFiles,
    expectedDurations,
    formatSeconds,
    longestFirst,
    parsePart,
    parseTimings,
    partitionTests,
    resolveConcurrency,
    serializeTimings,
} from "./lib/test-runner.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const option = (name) => args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const flag = (name) => args.includes(`--${name}`);
const unknown = args.filter((arg) => !/^--(carpeta|parte|concurrencia|archivos)=/.test(arg) && !["--listar", "--guardar-tiempos"].includes(arg));
if (unknown.length) throw new Error(`Opción desconocida: ${unknown.join(" ")}. Las opciones están al inicio de scripts/run-tests.mjs.`);

const folders = option("carpeta")?.split(",").filter(Boolean) ?? DEFAULT_TEST_FOLDERS;
const part = parsePart(option("parte"));
const saveTimings = flag("guardar-tiempos");
const onlyFiles = option("archivos")?.split(",").map((file) => file.trim().replace(/\\/g, "/")).filter(Boolean) ?? null;
if (saveTimings && (part || option("carpeta") || onlyFiles)) {
    throw new Error("--guardar-tiempos mide todas las pruebas juntas: no va con --parte, --carpeta ni --archivos.");
}
if (onlyFiles && part) throw new Error("--archivos ya dice qué correr: no va con --parte.");
const FILE_TIMEOUT_MS = 10 * 60 * 1000;

const timingsPath = path.join(root, TIMINGS_FILE);
const timings = existsSync(timingsPath) ? parseTimings(readFileSync(timingsPath, "utf8")) : {};
const discovered = discoverTestFiles(root, folders);
const durations = expectedDurations(discovered, timings);
if (onlyFiles) {
    const outside = onlyFiles.filter((file) => !discovered.includes(file));
    if (outside.length) throw new Error(`--archivos: no son pruebas de tests/: ${outside.join(", ")}.`);
}
const selected = onlyFiles ?? (part ? partitionTests(discovered, part.total, durations)[part.index - 1].files : discovered);
const files = longestFirst(selected, durations);

if (flag("listar")) {
    for (const file of files) console.log(file);
    process.exit(0);
}

const concurrency = resolveConcurrency(option("concurrencia") ?? process.env.TEST_CONCURRENCY, availableParallelism());
const scope = part ? `parte ${part.index} de ${part.total}` : folders.join(", ");
console.log(`Pruebas: ${files.length} archivos (${scope}), ${concurrency} a la vez.`);

const runFile = (file) => new Promise((resolve) => {
    const started = Date.now();
    const chunks = [];
    const child = spawn(process.execPath, [file], { cwd: root, env: process.env, stdio: ["ignore", "pipe", "pipe"] });
    child.stdout.on("data", (chunk) => chunks.push(chunk));
    child.stderr.on("data", (chunk) => chunks.push(chunk));
    const timer = setTimeout(() => {
        chunks.push(Buffer.from(`\nnot ok - ${file} pasó de ${formatSeconds(FILE_TIMEOUT_MS)} y se detuvo.\n`));
        child.kill("SIGKILL");
    }, FILE_TIMEOUT_MS);
    child.on("close", (code, signal) => {
        clearTimeout(timer);
        resolve({ file, ok: code === 0 && !signal, code, signal, ms: Date.now() - started, output: Buffer.concat(chunks).toString("utf8") });
    });
    child.on("error", (error) => {
        clearTimeout(timer);
        resolve({ file, ok: false, code: null, signal: null, ms: Date.now() - started, output: String(error?.stack ?? error) });
    });
});

const started = Date.now();
const results = [];
let next = 0;
const worker = async () => {
    while (next < files.length) {
        const file = files[next++];
        const result = await runFile(file);
        results.push(result);
        process.stdout.write(`\n── ${result.ok ? "✓" : "✗ FALLÓ"} ${file} (${formatSeconds(result.ms)})\n${result.output}`);
        if (!result.output.endsWith("\n")) process.stdout.write("\n");
    }
};
await Promise.all(Array.from({ length: Math.min(concurrency, files.length) }, worker));

const failed = results.filter((result) => !result.ok);
const slowest = [...results].sort((a, b) => b.ms - a.ms).slice(0, 8);
console.log(`\n${files.length} archivos en ${formatSeconds(Date.now() - started)} (${concurrency} a la vez).`);
console.log(`Los más lentos: ${slowest.map((result) => `${path.basename(result.file)} ${formatSeconds(result.ms)}`).join(" · ")}`);
if (failed.length) {
    console.error(`\nFallaron ${failed.length}:`);
    for (const result of failed) {
        console.error(`  ✗ ${result.file} (código ${result.code ?? "-"}${result.signal ? `, ${result.signal}` : ""})`);
    }
    if (saveTimings) console.error(`No se reescribió ${TIMINGS_FILE}: los tiempos se guardan solo si todas pasan.`);
    process.exit(1);
}
if (saveTimings) {
    const measured = Object.fromEntries(results.map((result) => [result.file, result.ms]));
    writeFileSync(timingsPath, serializeTimings(measured, new Date().toISOString().slice(0, 10)));
    console.log(`${TIMINGS_FILE} reescrito con ${results.length} tiempos (${concurrency} a la vez).`);
}
console.log("Todas pasaron.");
