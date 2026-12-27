#!/usr/bin/env node
/**
 * Corre las pruebas en paralelo: cada archivo en su propio proceso, hasta 4 a la vez.
 *
 *   node scripts/run-tests.mjs [script] [--concurrencia=N]
 *
 * `script` (por defecto `test:unit:secuencial`) es la lista de `package.json`, la misma que corre en orden con
 * `npm run`. Hasta el 2026-12-27 `npm run check` las corría una detrás de otra: 8 min de los 10 que tardaba la
 * «Verificación» de GitHub. Cada archivo es independiente (PGlite en memoria, carpetas temporales con `mkdtemp`),
 * así que el resultado es el mismo; la salida de cada uno se imprime entera al terminar, sin mezclarse.
 * Termina con código 1 si alguno falla, y los corre todos para mostrar cada falla de una vez.
 */
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { collectTestFiles, formatSeconds, resolveConcurrency } from "./lib/test-runner.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const entry = args.find((arg) => !arg.startsWith("--")) ?? "test:unit:secuencial";
const requested = args.find((arg) => arg.startsWith("--concurrencia="))?.split("=")[1] ?? process.env.TEST_CONCURRENCY;
const FILE_TIMEOUT_MS = 10 * 60 * 1000;

const { scripts } = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
const files = collectTestFiles(scripts, entry);
const concurrency = resolveConcurrency(requested, availableParallelism());
console.log(`Pruebas: ${files.length} archivos de ${entry}, ${concurrency} a la vez.`);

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
    process.exit(1);
}
console.log("Todas pasaron.");
