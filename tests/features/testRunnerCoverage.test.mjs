/**
 * Cada prueba corre exactamente una vez en la «Verificación» (2026-12-27).
 *
 * Hasta ese día, 19 pruebas cargaban otras con un `import` dinámico de su archivo `.test.mjs`, y al menos 33 corrían
 * dos o tres veces: 198 de 727 s de procesador en GitHub. Lo que fija:
 *   · ningún archivo de tests/ importa un `.test.mjs` (lo común va a un módulo sin `.test`);
 *   · no hay `*.test.mjs` fuera de tests/, donde el corredor no los vería;
 *   · el corredor (scripts/run-tests.mjs) encuentra cada `*.test.mjs` una vez, sin listas a mano;
 *   · `--parte=i/n` reparte todas, sin repetir ni dejar fuera, y siempre igual en cada máquina;
 *   · los scripts `test:*` de package.json solo llaman al corredor, y test:unit corre todo tests/.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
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
} from "../../scripts/lib/test-runner.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (relative) => readFileSync(path.join(root, relative), "utf8").replace(/\r\n/g, "\n");

/** Los archivos bajo `relative` cuyo nombre cumple `keep`, con `/`; independiente del corredor a propósito. */
const walk = (relative, keep) => {
    const out = [];
    for (const entry of readdirSync(path.join(root, relative), { withFileTypes: true })) {
        if (entry.name === "node_modules") continue;
        const child = `${relative}/${entry.name}`;
        if (entry.isDirectory()) out.push(...walk(child, keep));
        else if (keep(entry.name)) out.push(child);
    }
    return out;
};

/** Un `import` (estático o dinámico) de un archivo `.test.mjs`, con cualquier tipo de comillas. */
const TEST_IMPORT = /(?:\bimport\s*\(\s*|\bfrom\s+|^\s*import\s+)(["'`])[^"'`\n]*\.test\.mjs\1/m;

test("la regla reconoce cada forma de importar una prueba, y no un nombre suelto", () => {
    const ext = [".test", ".mjs"].join("");
    for (const sample of [
        `await import('./a${ext}');`,
        `await import("../b${ext}")`,
        "await import(`./c" + ext + "`);",
        `import "./d${ext}";`,
        `import { x } from "./e${ext}";`,
    ]) {
        assert.match(sample, TEST_IMPORT, sample);
    }
    assert.doesNotMatch(`const file = "tests/features/a${ext}";`, TEST_IMPORT);
    assert.doesNotMatch(`read("tests/features/a${ext}")`, TEST_IMPORT);
});

test("ninguna prueba importa otra: cada archivo corre una sola vez", () => {
    const offenders = walk("tests", (name) => /\.(mjs|cjs|js|ts)$/.test(name)).filter((file) => TEST_IMPORT.test(read(file)));
    assert.deepEqual(offenders, [], "lo común va a un módulo sin `.test` (por ejemplo tests/helpers/…), nunca a otra prueba");
});

test("no hay pruebas fuera de tests/, donde el corredor no las vería", () => {
    // Lo que se versionaría (respeta .gitignore): así no cuentan node_modules ni copias locales del repo.
    const listed = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "--", "*.test.mjs"], { cwd: root, encoding: "utf8" });
    const outside = listed.split("\n").map((line) => line.trim()).filter((file) => file && !file.startsWith("tests/"));
    assert.deepEqual(outside, []);
});

test("el corredor encuentra cada prueba de tests/ una vez y en el mismo orden en cada máquina", () => {
    const found = discoverTestFiles(root);
    const expected = walk("tests", (name) => name.endsWith(".test.mjs"));
    assert.ok(found.length > 250, `solo ${found.length} pruebas: ¿se perdió una carpeta?`);
    assert.equal(new Set(found).size, found.length, "ninguna repetida");
    assert.deepEqual([...found].sort(), [...expected].sort(), "las mismas que hay en disco");
    assert.deepEqual(found, [...found].sort(), "orden por puntos de código, no por idioma");
    assert.ok(found.includes("tests/features/testRunnerCoverage.test.mjs"));
    assert.ok(found.includes("tests/features/ciVerifiedSkip.test.mjs"));
});

test("una carpeta mal escrita o sin pruebas es un error, no «0 pruebas, todo bien»", () => {
    assert.throws(() => discoverTestFiles(root, ["tests/no-existe"]), /No existe la carpeta de pruebas tests\/no-existe/);
    for (const bad of ["../tests", "/tests", "C:/tests", "tests/../src", ""]) {
        assert.throws(() => discoverTestFiles(root, [bad]), /debe ser una carpeta del repo/, JSON.stringify(bad));
    }
    const dir = mkdtempSync(path.join(tmpdir(), "corredor-"));
    try {
        mkdirSync(path.join(dir, "tests", "sub"), { recursive: true });
        mkdirSync(path.join(dir, "tests", "node_modules", "dep"), { recursive: true });
        writeFileSync(path.join(dir, "tests", "sub", "ayuda.mjs"), "export const x = 1;\n");
        writeFileSync(path.join(dir, "tests", "node_modules", "dep", "x.test.mjs"), "");
        assert.throws(() => discoverTestFiles(dir, ["tests/sub"]), /La carpeta tests\/sub no tiene pruebas/);
        writeFileSync(path.join(dir, "tests", "sub", "b.test.mjs"), "");
        writeFileSync(path.join(dir, "tests", "a.test.mjs"), "");
        assert.deepEqual(discoverTestFiles(dir), ["tests/a.test.mjs", "tests/sub/b.test.mjs"], "sin node_modules");
        assert.deepEqual(discoverTestFiles(dir, ["tests", "tests/sub"]), ["tests/a.test.mjs", "tests/sub/b.test.mjs"], "carpetas que se solapan: sin repetir");
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});

test("--parte=i/n: entre 1 y n, o error", () => {
    assert.equal(parsePart(undefined), null);
    assert.deepEqual(parsePart("1/2"), { index: 1, total: 2 });
    assert.deepEqual(parsePart("3/3"), { index: 3, total: 3 });
    for (const bad of ["0/2", "3/2", "1/0", "a/b", "1-2", "1/2/3", ""]) {
        assert.throws(() => parsePart(bad), /se espera i\/n/, bad);
    }
});

test("--parte=i/n reparte todas, sin repetir ni dejar fuera, parejo y siempre igual", () => {
    const files = discoverTestFiles(root);
    const timings = existsSync(path.join(root, TIMINGS_FILE)) ? parseTimings(read(TIMINGS_FILE)) : {};
    const durations = expectedDurations(files, timings);
    const longest = Math.max(...durations.values());
    const sum = [...durations.values()].reduce((a, b) => a + b, 0);
    for (const total of [1, 2, 3, 4]) {
        const parts = partitionTests(files, total, durations);
        assert.equal(parts.length, total);
        const all = parts.flatMap((part) => part.files);
        assert.equal(all.length, files.length, `n=${total}: hay repetidas o faltan`);
        assert.deepEqual(new Set(all), new Set(files), `n=${total}: no son las mismas`);
        // El reparto voraz nunca deja una parte por encima del promedio más la prueba más larga.
        for (const part of parts) assert.ok(part.ms <= sum / total + longest, `n=${total}: una parte de ${part.ms} ms`);
        assert.deepEqual(partitionTests([...files].reverse(), total, durations), parts, "no depende del orden de entrada");
    }
});

test("el reparto pone cada prueba, de la más larga a la más corta, en la parte más liviana", () => {
    const durations = new Map([["a", 5], ["b", 4], ["c", 3], ["d", 3], ["e", 3]]);
    assert.deepEqual(longestFirst(["e", "d", "c", "b", "a"], durations), ["a", "b", "c", "d", "e"], "empate por nombre");
    assert.deepEqual(partitionTests(["a", "b", "c", "d", "e"], 2, durations), [
        { files: ["a", "d"], ms: 8 },
        { files: ["b", "c", "e"], ms: 10 },
    ]);
    assert.throws(() => partitionTests(["a"], 0, durations), /partes inválido/);
    assert.throws(() => partitionTests(["a"], 1.5, durations), /partes inválido/);
});

test("una prueba sin tiempo medido vale la mediana; sin ninguna medida, 1 s", () => {
    const durations = expectedDurations(["a", "b", "c", "nueva"], { a: 100, b: 900, c: 300, vieja: 99_999 });
    assert.deepEqual([...durations], [["a", 100], ["b", 900], ["c", 300], ["nueva", 300]]);
    assert.deepEqual([...expectedDurations(["x"], {})], [["x", 1000]]);
    assert.deepEqual([...expectedDurations(["x", "y"], { x: -5, y: Number.NaN })], [["x", 1000], ["y", 1000]]);
});

test("tests/tiempos.json: claves ordenadas, redondeadas a 100 ms y nunca 0", () => {
    const text = serializeTimings({ "tests/b.test.mjs": 1234, "tests/a.test.mjs": 20 }, "2026-12-27");
    assert.equal(text, `${JSON.stringify({ medido: "2026-12-27", ms: { "tests/a.test.mjs": 100, "tests/b.test.mjs": 1200 } }, null, 2)}\n`);
    assert.deepEqual(parseTimings(text), { "tests/a.test.mjs": 100, "tests/b.test.mjs": 1200 });
    assert.deepEqual(parseTimings('{"ms":{"a":"10","b":-1,"c":null,"d":20}}'), { d: 20 });
    assert.deepEqual(parseTimings("{}"), {});
    if (existsSync(path.join(root, TIMINGS_FILE))) {
        const saved = JSON.parse(read(TIMINGS_FILE));
        assert.match(saved.medido, /^\d{4}-\d{2}-\d{2}$/);
        for (const [file, ms] of Object.entries(saved.ms)) {
            assert.match(file, /^tests\/.+\.test\.mjs$/);
            assert.ok(Number.isInteger(ms) && ms >= 100 && ms % 100 === 0, `${file}: ${ms}`);
        }
    }
});

test("package.json: las pruebas solo pasan por el corredor, y test:unit corre todo tests/", () => {
    const { scripts } = JSON.parse(read("package.json"));
    const testScripts = Object.entries(scripts).filter(([name]) => name.startsWith("test:"));
    for (const [name, command] of testScripts) {
        // test:afectadas elige las pruebas de un cambio y las corre con el mismo corredor (`--archivos`, 2026-12-29;
        // tests/features/changeRisk.test.mjs comprueba que lo llame): no es una cadena aparte.
        if (name === "test:afectadas" && command === "node scripts/test-afectadas.mjs") continue;
        assert.match(command, /^node scripts\/run-tests\.mjs(?: --[a-z-]+(?:=[\w/,.-]+)?)*$/, `${name} debe llamar al corredor`);
    }
    assert.equal(scripts["test:unit"], "node scripts/run-tests.mjs");
    assert.equal(scripts["test:tiempos"], "node scripts/run-tests.mjs --guardar-tiempos");
    assert.equal(scripts["check:sin-build"], "npm run typecheck && npm run typecheck:functions && npm run typecheck:functions:full && npm run test:unit");
    assert.equal(scripts.check, "npm run check:sin-build && npm run build");
    // Cada carpeta de tests/ con pruebas tiene su atajo (npm run test:domain y las demás), como dice CLAUDE.md.
    for (const entry of readdirSync(path.join(root, "tests"), { withFileTypes: true })) {
        if (!entry.isDirectory() || walk(`tests/${entry.name}`, (name) => name.endsWith(".test.mjs")).length === 0) continue;
        assert.equal(scripts[`test:${entry.name}`], `node scripts/run-tests.mjs --carpeta=tests/${entry.name}`, `falta npm run test:${entry.name}`);
    }
});

test("cuántas a la vez: lo pedido, si no los núcleos, entre 1 y 4; y el tiempo en palabras", () => {
    assert.equal(resolveConcurrency("3", 16), 3);
    assert.equal(resolveConcurrency("8", 4), 8);
    assert.equal(resolveConcurrency("99", 4), 16);
    assert.equal(resolveConcurrency(undefined, 16), 4);
    assert.equal(resolveConcurrency(undefined, 3), 3);
    assert.equal(resolveConcurrency("0", 1), 1);
    assert.equal(resolveConcurrency("x", undefined), 2);
    assert.equal(formatSeconds(12_340), "12,3 s");
    assert.equal(formatSeconds(59_940), "59,9 s");
    assert.equal(formatSeconds(59_960), "1 min 00 s");
    assert.equal(formatSeconds(119_600), "2 min 00 s");
    assert.equal(formatSeconds(125_000), "2 min 05 s");
});
