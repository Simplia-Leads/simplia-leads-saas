/**
 * Publicar más rápido sin quitar controles (pedido del dueño, 2026-12-27).
 *
 * Lo que fija:
 *   · `deploy:staging` solo se salta la verificación si GitHub ya aprobó exactamente el mismo código: HEAD mismo, o
 *     la punta del PR cuando el merge no agregó nada (mismo árbol) y la base ya estaba dentro del PR. Cualquier duda
 *     (sin `gh`, sin ejecución exitosa, árboles distintos) verifica como siempre.
 *   · El corredor de pruebas en paralelo lee las mismas listas de `package.json`, rechaza un comando que no sabe
 *     correr (para que ninguna prueba se pierda) y las prueba todas.
 *   · `npm run check` sigue siendo lo mismo para GitHub (con la compilación de producción).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ciCoverageCandidates, findCiVerification, pickSuccessfulRun } from "../../scripts/lib/ci-verified.mjs";
import { collectTestFiles, formatSeconds, resolveConcurrency } from "../../scripts/lib/test-runner.mjs";

const read = (relative) => readFileSync(new URL(`../../${relative}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const test = (name, fn) => {
    try {
        fn();
        console.log(`ok - ${name}`);
    } catch (error) {
        console.error(`not ok - ${name}`);
        console.error(error);
        process.exitCode = 1;
    }
};

const trees = { HEAD: "T1", pr: "T1", other: "T2" };
const git = ({ ancestor = true } = {}) => ({
    treeOf: (rev) => trees[rev],
    isAncestor: () => ancestor,
});

test("un merge que no agregó nada sobre un PR que ya tenía la base: vale la verificación del PR", () => {
    const candidates = ciCoverageCandidates({ head: "HEAD", headTree: "T1", parents: ["base", "pr"], ...git() });
    assert.deepEqual(candidates, ["HEAD", "pr"]);
});

test("si el merge cambió algo o el PR no tenía la base, solo vale una verificación del propio HEAD", () => {
    assert.deepEqual(ciCoverageCandidates({ head: "HEAD", headTree: "T1", parents: ["base", "other"], ...git() }), ["HEAD"]);
    assert.deepEqual(ciCoverageCandidates({ head: "HEAD", headTree: "T1", parents: ["base", "pr"], ...git({ ancestor: false }) }), ["HEAD"]);
    assert.deepEqual(ciCoverageCandidates({ head: "HEAD", headTree: "T1", parents: ["base"], ...git() }), ["HEAD"]);
});

test("solo una ejecución exitosa cuenta", () => {
    assert.equal(pickSuccessfulRun([{ conclusion: "failure" }, { conclusion: "cancelled" }, { conclusion: "" }]), null);
    assert.deepEqual(pickSuccessfulRun([{ conclusion: "failure" }, { conclusion: "success", databaseId: 7 }]), { conclusion: "success", databaseId: 7 });
    assert.equal(pickSuccessfulRun(null), null);
});

test("busca en GitHub cada candidato y, ante cualquier duda, pide verificar", () => {
    const asked = [];
    const runGh = (args) => {
        const sha = args[args.indexOf("--commit") + 1];
        asked.push(sha);
        return JSON.stringify(sha === "pr" ? [{ conclusion: "success", databaseId: 42 }] : [{ conclusion: "failure", databaseId: 1 }]);
    };
    assert.deepEqual(findCiVerification({ candidates: ["HEAD", "pr"], runGh }), { sha: "pr", runId: 42 });
    assert.deepEqual(asked, ["HEAD", "pr"]);
    assert.ok(asked.length === 2);
    assert.match(findCiVerification({ candidates: ["HEAD"], runGh: () => "[]" }).reason, /no tiene una «Verificación» exitosa/);
    assert.match(findCiVerification({ candidates: ["HEAD"], runGh: () => { throw new Error("gh: not logged in"); } }).reason, /no se pudo consultar GitHub/);
    assert.match(findCiVerification({ candidates: ["HEAD"], runGh: () => "no es json" }).reason, /no se pudo consultar GitHub/);
});

test("el corredor junta las pruebas de los scripts anidados, en orden", () => {
    const scripts = {
        "test:unit:secuencial": "node a.test.mjs && npm run test:x",
        "test:x": "npm run test:y && node b.test.mjs",
        "test:y": "node c.test.mjs",
    };
    assert.deepEqual(collectTestFiles(scripts, "test:unit:secuencial"), ["a.test.mjs", "c.test.mjs", "b.test.mjs"]);
});

test("el corredor rechaza lo que no sabe correr, lo repetido y lo que no existe", () => {
    assert.throws(() => collectTestFiles({ t: "node a.test.mjs && vitest run" }, "t"), /no sabe correrlo/);
    assert.throws(() => collectTestFiles({ t: "node a.test.mjs --flag" }, "t"), /no sabe correrlo/);
    assert.throws(() => collectTestFiles({ t: "node a.test.mjs && node a.test.mjs" }, "t"), /repetidas/);
    assert.throws(() => collectTestFiles({ t: "npm run falta" }, "t"), /No existe el script «falta»/);
    assert.throws(() => collectTestFiles({ t: "npm run t" }, "t"), /se llama a sí mismo/);
});

test("cuántas a la vez: lo pedido, si no los núcleos, entre 1 y 4", () => {
    assert.equal(resolveConcurrency("3", 16), 3);
    assert.equal(resolveConcurrency("8", 4), 8);
    assert.equal(resolveConcurrency(undefined, 16), 4);
    assert.equal(resolveConcurrency(undefined, 8), 4);
    assert.equal(resolveConcurrency(undefined, 3), 3);
    assert.equal(resolveConcurrency("0", 1), 1);
    assert.equal(resolveConcurrency("x", undefined), 2);
    assert.equal(formatSeconds(12_340), "12,3 s");
    assert.equal(formatSeconds(125_000), "2 min 05 s");
});

test("package.json: check igual para GitHub, test:unit en paralelo sobre la misma lista", () => {
    const { scripts } = JSON.parse(read("package.json"));
    assert.equal(scripts.check, "npm run check:sin-build && npm run build");
    assert.equal(scripts["check:sin-build"], "npm run typecheck && npm run typecheck:functions && npm run typecheck:functions:full && npm run test:unit");
    assert.equal(scripts["test:unit"], "node scripts/run-tests.mjs test:unit:secuencial");
    const files = collectTestFiles(scripts, "test:unit:secuencial");
    assert.ok(files.length > 250, `solo ${files.length} pruebas: ¿se perdió una lista?`);
    assert.ok(files.includes("tests/features/ciVerifiedSkip.test.mjs"), "esta prueba debe correr en la verificación");
    for (const name of Object.keys(scripts).filter((key) => /^test:(domain|application|infrastructure|conversation|features:\d)$/.test(key))) {
        for (const file of collectTestFiles(scripts, name)) assert.ok(files.includes(file), `${file} (${name}) no corre en test:unit`);
    }
    assert.match(read(".github/workflows/verificacion.yml"), /run: npm run check\n/);
});

test("deploy-staging: --verificar obliga a verificar, y sin aprobación de GitHub verifica aquí", () => {
    const source = read("scripts/deploy-staging.mjs");
    assert.match(source, /if \(forceCheck\) return \{ reason: "se pidió --verificar" \}/);
    assert.match(source, /ciCoverageCandidates\(\{/);
    assert.match(source, /findCiVerification\(\{ candidates, runGh \}\)/);
});
