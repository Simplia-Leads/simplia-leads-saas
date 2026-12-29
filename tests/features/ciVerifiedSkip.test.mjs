/**
 * No repetir lo que GitHub ya verificó, sin saltarse nada (pedido del dueño, 2026-12-27).
 *
 * Lo que fija:
 *   · La «Verificación» (su trabajo «Plan»), `deploy:staging` y `deploy:prod` solo se saltan las pruebas si GitHub ya
 *     aprobó exactamente el mismo árbol: el del propio commit o, siguiendo merges que no agregaron nada (mismo árbol y
 *     base dentro de la punta), el de la punta de cada PR. Cualquier duda (sin `gh`, historia ilegible, árboles
 *     distintos, sin ejecución exitosa) verifica completo.
 *   · La «Verificación» corre lo mismo que `npm run check`, repartido en trabajos paralelos, y la regla de GitHub exige
 *     su último trabajo, «Verificación», que pasa solo si todo pasó o si el mismo árbol ya había pasado.
 *   · `deploy:prod` ya no publica por su cuenta (Cloudflare publica al unir a main): solo con --publicar.
 * El corredor de pruebas se prueba en testRunnerCoverage.test.mjs.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
    ciCoverageChain,
    findCiVerification,
    findHeadVerification,
    githubCoverageFunctions,
    pickSuccessfulRun,
} from "../../scripts/lib/ci-verified.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (relative) => readFileSync(path.join(root, relative), "utf8").replace(/\r\n/g, "\n");

/** Una historia de mentira: cada commit con su árbol y sus padres; `ancestors` son los pares [ancestro, descendiente]. */
const history = (commits, ancestors = []) => ({
    treeOf: (sha) => {
        if (!commits[sha]) throw new Error(`no existe ${sha}`);
        return commits[sha].tree;
    },
    parentsOf: (sha) => commits[sha].parents,
    isAncestor: (ancestor, descendant) => ancestors.some(([a, d]) => a === ancestor && d === descendant),
});

// Una «a producción»: f1 es la punta del último PR a staging (ya tenía staging), s1 su merge en staging, y m1 el merge
// de prueba que GitHub arma para el PR de staging a main (main ya estaba dentro de staging). Los tres, el mismo árbol.
const release = {
    m1: { tree: "T1", parents: ["main0", "s1"] },
    s1: { tree: "T1", parents: ["s0", "f1"] },
    f1: { tree: "T1", parents: ["s0"] },
};
const releaseAncestors = [["main0", "s1"], ["s0", "f1"]];

test("«a producción»: el PR de staging a main llega hasta la punta del último PR a staging", () => {
    assert.deepEqual(ciCoverageChain({ head: "m1", ...history(release, releaseAncestors) }), ["m1", "s1", "f1"]);
});

test("la cadena se corta en cuanto un merge agregó algo o la base no estaba dentro", () => {
    // El PR a staging no tenía la última staging: su merge juntó dos cosas y el árbol es otro.
    const stale = { ...release, f1: { tree: "T9", parents: ["s0"] } };
    assert.deepEqual(ciCoverageChain({ head: "m1", ...history(stale, releaseAncestors) }), ["m1", "s1"]);
    // main tiene un arreglo urgente que staging no trae: unirlos sería otro código.
    assert.deepEqual(ciCoverageChain({ head: "m1", ...history(release, [["s0", "f1"]]) }), ["m1"]);
    // Un commit normal (un solo padre) solo se cubre a sí mismo.
    assert.deepEqual(ciCoverageChain({ head: "f1", ...history(release, releaseAncestors) }), ["f1"]);
});

test("la cadena tiene tope", () => {
    const commits = {};
    const ancestors = [];
    for (let i = 0; i < 10; i += 1) {
        commits[`c${i}`] = { tree: "T", parents: [`b${i}`, `c${i + 1}`] };
        ancestors.push([`b${i}`, `c${i + 1}`]);
    }
    commits.c10 = { tree: "T", parents: ["x"] };
    assert.deepEqual(ciCoverageChain({ head: "c0", ...history(commits, ancestors), maxDepth: 3 }), ["c0", "c1", "c2", "c3"]);
});

test("busca de la más cercana a la más lejana y usa la primera ejecución exitosa", () => {
    const asked = [];
    const runGh = (args) => {
        assert.deepEqual(args.slice(0, 4), ["run", "list", "--workflow", "verificacion.yml"]);
        const sha = args[args.indexOf("--commit") + 1];
        asked.push(sha);
        return JSON.stringify(sha === "f1" ? [{ conclusion: "success", databaseId: 42 }] : [{ conclusion: "", databaseId: 9 }]);
    };
    assert.deepEqual(findHeadVerification({ head: "m1", functions: history(release, releaseAncestors), runGh }), { sha: "f1", runId: 42 });
    assert.deepEqual(asked, ["m1", "s1", "f1"]);
});

test("ante cualquier duda, verifica completo", () => {
    assert.match(findHeadVerification({ head: "nada", functions: history(release), runGh: () => "[]" }).reason, /no se pudo leer la historia \(no existe nada\)/);
    assert.match(findCiVerification({ candidates: ["HEAD"], runGh: () => "[]" }).reason, /no tiene una «Verificación» exitosa/);
    assert.match(findCiVerification({ candidates: ["HEAD"], runGh: () => { throw new Error("gh: not logged in"); } }).reason, /no se pudo consultar GitHub \(gh: not logged in\)/);
    assert.match(findCiVerification({ candidates: ["HEAD"], runGh: () => "no es json" }).reason, /no se pudo consultar GitHub/);
});

test("solo una ejecución exitosa cuenta", () => {
    assert.equal(pickSuccessfulRun([{ conclusion: "failure" }, { conclusion: "cancelled" }, { conclusion: "" }]), null);
    assert.deepEqual(pickSuccessfulRun([{ conclusion: "failure" }, { conclusion: "success", databaseId: 7 }]), { conclusion: "success", databaseId: 7 });
    assert.equal(pickSuccessfulRun(null), null);
});

test("contra la API de GitHub: árbol y padres pidiendo cada commit una vez, y ancestro con compare", () => {
    const calls = [];
    const runGh = (args) => {
        calls.push(args[1]);
        if (args[1] === "repos/o/r/git/commits/m1") return JSON.stringify({ tree: { sha: "T1" }, parents: [{ sha: "main0" }, { sha: "s1" }] });
        const status = { "main0...s1": "ahead", "c...d": "identical", "a...b": "diverged", "e...f": "behind" }[args[1].split("/").pop()];
        if (status && args[1].startsWith("repos/o/r/compare/") && args.includes(".status")) return `${status}\n`;
        throw new Error(`consulta inesperada: ${args.join(" ")}`);
    };
    const github = githubCoverageFunctions({ repo: "o/r", runGh });
    assert.equal(github.treeOf("m1"), "T1");
    assert.deepEqual(github.parentsOf("m1"), ["main0", "s1"]);
    assert.equal(calls.filter((call) => call.endsWith("/git/commits/m1")).length, 1, "cada commit se pide una sola vez");
    assert.equal(github.isAncestor("main0", "s1"), true);
    assert.equal(github.isAncestor("c", "d"), true);
    assert.equal(github.isAncestor("a", "b"), false);
    assert.equal(github.isAncestor("e", "f"), false);
});

test("ya-verificado (el «Plan»): ante la duda escribe verificado=false y nunca falla", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "plan-"));
    try {
        for (const [args, reason] of [[[], /faltan GITHUB_REPOSITORY o GITHUB_SHA/], [["--verificar"], /se pidió --verificar/]]) {
            const output = path.join(dir, `salida-${args.length}`);
            const summary = path.join(dir, `resumen-${args.length}`);
            const stdout = execFileSync(process.execPath, ["scripts/ci/ya-verificado.mjs", ...args], {
                cwd: root,
                encoding: "utf8",
                // En GitHub estas variables existen: se vacían para no consultar la API desde una prueba.
                env: { ...process.env, GITHUB_REPOSITORY: "", GITHUB_SHA: "", GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: summary },
            });
            assert.match(stdout, reason);
            assert.equal(readFileSync(output, "utf8"), "verificado=false\n");
            assert.match(readFileSync(summary, "utf8"), reason);
        }
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
    const script = read("scripts/ci/ya-verificado.mjs");
    assert.match(script, /findHeadVerification\(\{ head, functions: githubCoverageFunctions\(\{ repo, runGh \}\), runGh \}\)/);
});

test("deploy:staging y deploy:prod usan la misma regla con el git local, y --verificar obliga a verificar", () => {
    for (const file of ["scripts/deploy-staging.mjs", "scripts/deploy-production.mjs"]) {
        const source = read(file);
        assert.match(source, /findHeadVerification\(\{ head: commit, functions: gitCoverageFunctions\(root\), runGh: ghRunner\(root\) \}\)/, file);
        assert.match(source, /se pidió --verificar/, file);
        assert.match(source, /npm run check:sin-build/, `${file}: sin aprobación de GitHub, verifica aquí`);
    }
});

test("deploy:prod no publica por su cuenta: solo con --publicar, y espera a que simplialeads.com sirva lo mismo", () => {
    const source = read("scripts/deploy-production.mjs");
    const code = source.split("\n").filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line));
    assert.deepEqual(code.filter((line) => line.includes("wrangler deploy")).map((line) => line.trim()), ["if (publish) run('npx wrangler deploy');"]);
    assert.match(source, /const publish = process\.argv\.includes\('--publicar'\)/);
    assert.match(source, /run\('npm run build'\)/);
    assert.match(source, /productionBundleProblems\(/);
    assert.doesNotMatch(source, /run\('npm run check'\)/, "las pruebas completas, solo si GitHub no las pasó");
    assert.match(source, /while \(served !== entry && Date\.now\(\) < deadline\)/, "espera a Cloudflare con un tope");
});

/** Los trabajos de un workflow: id → texto de su bloque. Sin parser de YAML: alcanza para lo que se comprueba aquí. */
const jobBlocks = (yaml) => {
    const blocks = new Map();
    let current = null;
    for (const line of yaml.split(/^jobs:\n/m)[1].split("\n")) {
        const header = line.match(/^ {2}([\w-]+):\s*$/);
        if (header) {
            current = header[1];
            blocks.set(current, "");
        } else if (current) {
            blocks.set(current, `${blocks.get(current)}${line}\n`);
        }
    }
    return blocks;
};
const verification = read(".github/workflows/verificacion.yml");
const jobs = jobBlocks(verification);

test("la «Verificación» corre lo mismo que npm run check, con las pruebas repartidas en partes", () => {
    const runs = [...verification.matchAll(/^\s+(?:- )?run: (.+)$/gm)].map((match) => match[1].trim());
    const { scripts } = JSON.parse(read("package.json"));
    // Cada paso de `npm run check` corre en GitHub; test:unit, repartido en las partes de «Pruebas».
    for (const step of [...scripts["check:sin-build"].split(" && "), "npm run build"]) {
        if (step !== "npm run test:unit") assert.ok(runs.includes(step), `la Verificación no corre «${step}»`);
    }
    const tests = jobs.get("pruebas");
    const total = Number(tests.match(/--parte=\$\{\{ matrix\.parte \}\}\/(\d+)/)?.[1]);
    const matrix = tests.match(/parte: \[([\d, ]+)\]/)?.[1].split(",").map(Number);
    assert.ok(total >= 2, "las pruebas van repartidas");
    assert.deepEqual(matrix, Array.from({ length: total }, (_, index) => index + 1), "cada parte, una vez");
    assert.match(tests, /run: node scripts\/run-tests\.mjs --parte=\$\{\{ matrix\.parte \}\}\/\d+\n/, "sin --carpeta: todas las de tests/");
    assert.match(tests, /fail-fast: false/);
});

test("el último trabajo se llama «Verificación» (lo exige la regla de GitHub) y falla si algo falló", () => {
    const named = [...jobs].filter(([, block]) => /^ {4}name: Verificación$/m.test(block));
    assert.equal(named.length, 1, "un solo trabajo con ese nombre");
    const [id, block] = named[0];
    const needs = block.match(/needs: \[([^\]]+)\]/)?.[1].split(",").map((name) => name.trim());
    assert.deepEqual(new Set(needs), new Set([...jobs.keys()].filter((key) => key !== id)), "espera a todos los demás");
    assert.match(block, /if: always\(\)/, "un trabajo saltado cuenta como aprobado: este nunca se salta");
    assert.match(block, /if \[ "\$PLAN" = success \] && \[ "\$VERIFICADO" = true \]/);
    assert.match(block, /if \[ "\$TIPOS" = success \] && \[ "\$FUNCIONES" = success \] && \[ "\$PRUEBAS" = success \]/);
    assert.match(block, /exit 1\n/);
});

test("el «Plan» decide con la misma regla, y los demás trabajos solo se saltan si el árbol ya pasó", () => {
    const plan = jobs.get("plan");
    assert.match(plan, /run: node scripts\/ci\/ya-verificado\.mjs/);
    assert.match(plan, /actions: read/, "gh run list necesita leer las ejecuciones");
    for (const id of ["tipos", "funciones", "pruebas"]) {
        assert.match(jobs.get(id), /needs: plan\n/, id);
        assert.match(jobs.get(id), /if: \$\{\{ !cancelled\(\) && needs\.plan\.outputs\.verificado != 'true' \}\}/, id);
    }
});

test("la caché que leen los PR la guardan staging y main, con la misma clave", () => {
    const cache = read(".github/workflows/cache-verificacion.yml");
    const action = read(".github/actions/preparar-node/action.yml");
    assert.match(cache, /push:\n\s+branches: \[staging, main\]/);
    assert.match(cache, /guardar: "true"/);
    const denoKey = (text) => text.match(/key: (deno-[^\n]+)/)?.[1];
    assert.ok(denoKey(verification), "la Verificación lee la caché de Deno");
    assert.equal(denoKey(cache), denoKey(verification));
    assert.match(action, /key: node-modules-\$\{\{ runner\.os \}\}-node24-\$\{\{ hashFiles\('package-lock\.json'\) \}\}/);
    assert.match(action, /node-version: 24/);
    // Desde un PR solo se lee: lo guardado en un PR queda encerrado en ese PR.
    assert.doesNotMatch(verification, /actions\/cache\/save|guardar: "true"/);
});
