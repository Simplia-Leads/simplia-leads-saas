/**
 * Reglas puras del corredor de pruebas (`scripts/run-tests.mjs`).
 *
 * El corredor encuentra las pruebas solo: todo `*.test.mjs` bajo `tests/`. Una prueba nueva corre sin registrarla en
 * ningún lado. Hasta el 2026-12-27 las listas vivían en `package.json`, como cadenas `node a && node b`. Windows corta
 * un comando a los 8 191 caracteres, así que la lista se partió en cuatro, y 17 pruebas importaban otras con
 * `await import("./x.test.mjs")` para no alargarla. 33 de las importadas también estaban en la lista: corrían dos
 * veces, 198 de 727 s de procesador en la «Verificación». tests/features/testRunnerCoverage.test.mjs impide volver a
 * encadenar.
 */
import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

export const TEST_FILE = /\.test\.mjs$/;
export const DEFAULT_TEST_FOLDERS = Object.freeze(["tests"]);
/** Duraciones medidas, en ms, por archivo. Se reescribe con `npm run test:tiempos`. */
export const TIMINGS_FILE = "tests/tiempos.json";

/** Comparación por puntos de código: el orden no puede depender del idioma de la máquina. */
const byPath = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

const normalizeFolder = (folder) => {
    const clean = String(folder).trim().replace(/\\/g, "/").replace(/\/+$/, "");
    if (!clean || clean.startsWith("/") || /^[a-z]:/i.test(clean) || clean.split("/").includes("..")) {
        throw new Error(`--carpeta=${folder}: debe ser una carpeta del repo, como tests/domain.`);
    }
    return clean;
};

/**
 * Todos los `*.test.mjs` bajo esas carpetas (relativas a `root`), con `/`, ordenados y sin repetir. Una carpeta que no
 * existe o no tiene pruebas es un error: un nombre mal escrito no puede terminar en «0 pruebas, todo bien».
 */
export const discoverTestFiles = (root, folders = DEFAULT_TEST_FOLDERS) => {
    const found = new Set();
    /** Agrega las pruebas de la carpeta y devuelve cuántas tiene (aunque otra carpeta ya las haya agregado). */
    const walk = (relative) => {
        let count = 0;
        for (const entry of readdirSync(path.join(root, relative), { withFileTypes: true })) {
            const child = `${relative}/${entry.name}`;
            if (entry.isDirectory()) {
                if (entry.name !== "node_modules") count += walk(child);
            } else if (TEST_FILE.test(entry.name)) {
                found.add(child);
                count += 1;
            }
        }
        return count;
    };
    for (const folder of folders) {
        const clean = normalizeFolder(folder);
        const absolute = path.join(root, clean);
        if (!existsSync(absolute) || !statSync(absolute).isDirectory()) throw new Error(`No existe la carpeta de pruebas ${clean}.`);
        if (walk(clean) === 0) throw new Error(`La carpeta ${clean} no tiene pruebas (*.test.mjs).`);
    }
    return [...found].sort(byPath);
};

/** `--parte=2/3` → `{ index: 2, total: 3 }`; sin la opción, null. */
export const parsePart = (value) => {
    if (value === undefined || value === null) return null;
    const match = String(value).match(/^(\d+)\/(\d+)$/);
    const index = Number(match?.[1]);
    const total = Number(match?.[2]);
    if (!match || total < 1 || index < 1 || index > total) {
        throw new Error(`--parte=${value}: se espera i/n con 1 ≤ i ≤ n, por ejemplo --parte=1/2.`);
    }
    return { index, total };
};

/** `tests/tiempos.json` leído: solo números finitos y no negativos; cualquier otra cosa se ignora. */
export const parseTimings = (text) => {
    const parsed = JSON.parse(text);
    const source = parsed && typeof parsed === "object" && parsed.ms && typeof parsed.ms === "object" ? parsed.ms : {};
    const timings = {};
    for (const [file, ms] of Object.entries(source)) {
        if (Number.isFinite(ms) && ms >= 0) timings[file] = ms;
    }
    return timings;
};

/** El contenido de `tests/tiempos.json`: claves ordenadas y redondeadas a 100 ms, para que cambie poco entre corridas. */
export const serializeTimings = (measured, measuredOn) => {
    const ms = {};
    for (const file of Object.keys(measured).sort(byPath)) ms[file] = Math.max(100, Math.round(measured[file] / 100) * 100);
    return `${JSON.stringify({ medido: measuredOn, ms }, null, 2)}\n`;
};

/**
 * Duración esperada de cada archivo, en ms: la medida o, si es una prueba nueva, la mediana de las medidas (1 s si no
 * hay ninguna). Las medidas de archivos que ya no existen se ignoran.
 */
export const expectedDurations = (files, timings = {}) => {
    const measured = (file) => (Number.isFinite(timings[file]) && timings[file] >= 0 ? timings[file] : null);
    const known = files.map(measured).filter((ms) => ms !== null).sort((a, b) => a - b);
    const fallback = known.length ? known[Math.floor(known.length / 2)] : 1000;
    return new Map(files.map((file) => [file, measured(file) ?? fallback]));
};

/** El orden de corrida: la más larga primero, para que ninguna larga quede sola al final; empate por nombre. */
export const longestFirst = (files, durations) =>
    [...files].sort((a, b) => (durations.get(b) ?? 0) - (durations.get(a) ?? 0) || byPath(a, b));

/**
 * Reparte en `total` partes de duración parecida: cada archivo, del más largo al más corto, va a la parte más liviana
 * (LPT). Es determinista: dos trabajos de GitHub sobre el mismo commit calculan el mismo reparto, así que ninguno corre
 * un archivo del otro ni queda uno fuera.
 */
export const partitionTests = (files, total, durations) => {
    if (!Number.isInteger(total) || total < 1) throw new Error(`Número de partes inválido: ${total}.`);
    const parts = Array.from({ length: total }, () => ({ files: [], ms: 0 }));
    for (const file of longestFirst(files, durations)) {
        let lightest = parts[0];
        for (const part of parts) if (part.ms < lightest.ms) lightest = part;
        lightest.files.push(file);
        lightest.ms += durations.get(file) ?? 0;
    }
    return parts;
};

/**
 * Cuántas a la vez: lo que pida quien corre; si no, los núcleos de la máquina, hasta 4. Medido el 2026-12-27 en
 * Windows con 8 núcleos lógicos: 28 min de a 1, 6 min de a 4 y 8 min 36 s de a 8 (las pruebas con PGlite compiten
 * por el procesador). GitHub tiene 4.
 */
export const MAX_DEFAULT_CONCURRENCY = 4;
export const resolveConcurrency = (requested, cores) => {
    const asked = Number(requested);
    if (Number.isInteger(asked) && asked > 0) return Math.min(asked, 16);
    const available = Number.isInteger(cores) && cores > 0 ? cores : 2;
    return Math.max(1, Math.min(available, MAX_DEFAULT_CONCURRENCY));
};

/** «12,3 s» o «2 min 05 s». */
export const formatSeconds = (ms) => {
    const seconds = Math.max(0, ms) / 1000;
    if (seconds < 59.95) return `${seconds.toFixed(1).replace(".", ",")} s`;
    // Se redondea antes de partir: 119,6 s es «2 min 00 s», no «1 min 60 s».
    const rounded = Math.round(seconds);
    const minutes = Math.floor(rounded / 60);
    return `${minutes} min ${String(rounded - minutes * 60).padStart(2, "0")} s`;
};
