// scripts/publicar.mjs: qué falta subir a un entorno, calculado sin listas a mano (pedido del dueño, 2026-12-27:
// «las cosas que ya se habían hecho ya no se vuelvan a tocar; si es que se tocaron, ahí sí»).
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import createJiti from "jiti";

import {
    APP_INPUTS,
    FUNCTIONS_DIR,
    PUBLISH_ORDER,
    appInputsChanged,
    chainModuleSource,
    functionClosure,
    packageAffectsApp,
    pendingDataSteps,
    pendingMigrations,
    pendingPatchFiles,
    REQUIRED_IN_PRODUCTION,
    requiredSecretsMissing,
    probeVerdict,
    runtimeImports,
    staleFunctions,
} from "../../scripts/lib/publish-plan.mjs";
import { NOTHING_PENDING, RELEASE_STEPS, pendingManualSteps, scriptStepArgs, stepIsDone } from "../../scripts/lib/release-steps.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (file) => readFileSync(path.join(root, file), "utf8");
const readOrNull = (file) => {
    try {
        return read(file);
    } catch {
        return null;
    }
};

test("solo cuentan los imports que existen al correr: los de tipos se borran al compilar", () => {
    const source = `
        import type { Database } from "./database.types.ts";
        import { type Json, toJson } from "./db-typing.ts";
        import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
        export type { Row } from "./rows.ts";
        export * from "./reexport.ts";
        const lazy = () => import("./lazy.ts");
        type Row2 = import("./type-position.ts").Row;
        // import { gone } from "./commented.ts";
        const text = "import('./in-a-string.ts')";
    `;
    assert.deepEqual(runtimeImports(source).sort(), [
        "./db-typing.ts", "./lazy.ts", "./reexport.ts", "https://esm.sh/@supabase/supabase-js@2",
    ]);
});

test("la sonda: una función que el entorno aún no tiene espera su despliegue; lo demás es una falla, entera", () => {
    const line = (name, probe, expected, status) => JSON.stringify({ probe, name, expected, status, summary: "{}", ok: expected === status });
    const done = (checks, failed) => JSON.stringify({ done: true, checks, failed });
    const lines = [
        "Entorno: producción · …",
        line("send-billing-reminders", "token-inventado", 401, 401),
        line("lead-attend-reminder-sweep", "token-inventado", 401, 404),
        line("lead-attend-reminder-sweep", "llave-publica", 401, 404),
        "{no es json",
    ];
    const output = [...lines, done(3, 2)].join("\n");
    // Auditoría de producción el 2026-12-27: la función nueva respondió 404 y la subida se detuvo sin decir cuál.
    assert.deepEqual(probeVerdict(output, new Set(["lead-attend-reminder-sweep"])), {
        complete: true, failed: 2, failures: [], waiting: ["lead-attend-reminder-sweep"],
    });
    // Se cayó después de los 404 (Codex, PR #164): sin su última línea, no terminó, aunque nada haya «fallado».
    const crashed = probeVerdict([...lines, "TypeError: fetch failed"].join("\n"), new Set(["lead-attend-reminder-sweep"]));
    assert.equal(crashed.complete, false);
    assert.deepEqual(crashed.failures, []);
    // Una última línea que no cuadra con lo leído tampoco vale.
    assert.equal(probeVerdict([...lines, done(35, 2)].join("\n")).complete, false);
    // Con --apply ya se desplegó: el mismo 404 es una falla, y se muestra la línea, no el final de la salida.
    const applied = probeVerdict(output, new Set());
    assert.equal(applied.failures.length, 2);
    assert.match(applied.failures[0], /lead-attend-reminder-sweep/);
    // Una función que acepta la llave pública nunca «espera»: es el hallazgo que la sonda existe para ver.
    const open = probeVerdict([line("send-scheduled-reports", "llave-publica", 401, 200), done(1, 1)].join("\n"), new Set(["send-scheduled-reports"]));
    assert.equal(open.failures.length, 1);
    assert.deepEqual(open.waiting, []);
    // Una sonda que se cayó antes de empezar no tiene líneas fallidas ni la última: no cuenta como «pasó».
    assert.deepEqual(probeVerdict("Error: fetch failed"), { complete: false, failed: 0, failures: [], waiting: [] });
});

test("el paquete de una función sigue sus imports relativos, sin lo remoto ni los tipos", () => {
    const files = {
        [`${FUNCTIONS_DIR}/demo/index.ts`]: 'import { a } from "../_shared/a.ts";\nimport type { T } from "../_shared/types.ts";\nimport x from "npm:x";',
        [`${FUNCTIONS_DIR}/_shared/a.ts`]: 'export { b } from "./b.ts";',
        [`${FUNCTIONS_DIR}/_shared/b.ts`]: 'import { a } from "./a.ts";\nexport const b = 1;',
        [`${FUNCTIONS_DIR}/_shared/types.ts`]: "export type T = 1;",
    };
    const cache = new Map();
    assert.deepEqual(functionClosure("demo", (file) => files[file] ?? null, cache), [
        `${FUNCTIONS_DIR}/_shared/a.ts`, `${FUNCTIONS_DIR}/_shared/b.ts`, `${FUNCTIONS_DIR}/demo/index.ts`,
    ]);
    assert.ok(cache.has(`${FUNCTIONS_DIR}/_shared/a.ts`), "los imports de cada archivo se leen una vez");
    assert.deepEqual(functionClosure("no-existe", () => null), []);
});

test("con el código real: lead-workflow-api lleva el espejo del Historial y no database.types.ts", () => {
    const closure = functionClosure("lead-workflow-api", readOrNull);
    assert.ok(closure.includes(`${FUNCTIONS_DIR}/_shared/lead-history-mirror.ts`));
    assert.ok(closure.includes(`${FUNCTIONS_DIR}/_shared/lead-workflow-executor.ts`));
    assert.ok(!closure.includes(`${FUNCTIONS_DIR}/_shared/database.types.ts`), "solo se importa como tipo");
});

test("una función se despliega si no existe, si cambia con lo que se publica o si cambió después de desplegarla", () => {
    const deployed = new Map([["vieja", 1_000], ["al-dia", 5_000], ["cambia", 9_000]]);
    const changes = { vieja: { commit: "abc", time: 2_000 }, "al-dia": { commit: "def", time: 4_000 }, cambia: null };
    const stale = staleFunctions({
        slugs: ["al-dia", "cambia", "nueva", "vieja"],
        deployed,
        lastChange: (slug) => changes[slug] ?? null,
        changing: new Set(["cambia"]),
    });
    assert.deepEqual(stale.map((item) => [item.slug, item.reason]), [["cambia", "cambia con lo que se publica"], ["nueva", "nueva"], ["vieja", "cambió"]]);
    assert.equal(stale.find((item) => item.slug === "vieja").deployedAt, 1_000);
});

test("migraciones: pendientes, desconocidas y cuándo hace falta --include-all", () => {
    assert.deepEqual(pendingMigrations({ local: ["1", "2", "3"], remote: ["1", "2", "3"] }), { pending: [], unknownRemote: [], needsIncludeAll: false });
    assert.deepEqual(pendingMigrations({ local: ["1", "2", "3"], remote: ["1"] }), { pending: ["2", "3"], unknownRemote: [], needsIncludeAll: false });
    // Un arreglo urgente dejó viva una más nueva que una pendiente.
    assert.deepEqual(pendingMigrations({ local: ["1", "2", "3"], remote: ["1", "3", "9"] }), { pending: ["2"], unknownRemote: ["9"], needsIncludeAll: true });
});

test("la app se vuelve a publicar solo si cambió algo que la compila", () => {
    assert.deepEqual(appInputsChanged({ changedFiles: ["tests/x.test.mjs", "docs/a.md", "supabase/functions/a/index.ts"], environment: "pruebas" }), []);
    assert.deepEqual(appInputsChanged({ changedFiles: ["src/App.tsx", "docs/a.md"], environment: "pruebas" }), ["src/App.tsx"]);
    assert.deepEqual(appInputsChanged({ changedFiles: [".env.staging"], environment: "produccion" }), []);
    assert.deepEqual(appInputsChanged({ changedFiles: [".env.staging"], environment: "pruebas" }), [".env.staging"]);
    assert.deepEqual(appInputsChanged({ changedFiles: [], environment: "produccion", packageChanged: true }), ["package.json"]);
    assert.ok(APP_INPUTS.includes("src/") && APP_INPUTS.includes("package-lock.json"));
});

test("de package.json cuentan las dependencias y los comandos que compilan, no el de las pruebas", () => {
    const base = { dependencies: { react: "18" }, scripts: { build: "vite build", test: "node a" } };
    assert.equal(packageAffectsApp(base, { ...base, scripts: { ...base.scripts, test: "node b" } }), false);
    assert.equal(packageAffectsApp(base, { ...base, dependencies: { react: "19" } }), true);
    assert.equal(packageAffectsApp(base, { ...base, scripts: { ...base.scripts, build: "vite build --x" } }), true);
});

test("los parches de n8n que faltan van en el orden en que se escribieron", () => {
    const patch = "export const patchWorkflow = (workflow) => workflow;";
    const files = pendingPatchFiles([
        { file: "scripts/n8n_b.mjs", time: 20, source: patch },
        { file: "scripts/n8n_a.mjs", time: 20, source: patch },
        { file: "scripts/n8n_primero.mjs", time: 10, source: patch },
        { file: "scripts/n8n_sin_parche.mjs", time: 5, source: "console.log(1);" },
        { file: "scripts/otro.mjs", time: 1, source: patch },
        { file: "scripts/n8n/workflow-shape.mjs", time: 1, source: patch },
    ]);
    assert.deepEqual(files, ["scripts/n8n_primero.mjs", "scripts/n8n_a.mjs", "scripts/n8n_b.mjs"]);
});

test("la cadena de parches los aplica en orden, como un solo parche para el despliegue con guardas", async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "cadena-"));
    try {
        const urls = ["uno", "dos", "tres"].map((name) => {
            const file = path.join(dir, `${name}.mjs`);
            writeFileSync(file, `export const patchWorkflow = (workflow) => ({ ...workflow, pasos: [...workflow.pasos, "${name}"] });\n`);
            return pathToFileURL(file).href;
        });
        const chain = path.join(dir, "cadena.mjs");
        writeFileSync(chain, chainModuleSource(urls));
        const { patchWorkflow } = await import(pathToFileURL(chain).href);
        assert.deepEqual(patchWorkflow({ pasos: [] }).pasos, ["uno", "dos", "tres"]);
        assert.throws(() => chainModuleSource([]));
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});

test("faltan los secretos que el código no trae ni pone la plataforma", () => {
    const plans = {
        GENERADO: { source: "generated" },
        LOCAL_OBLIGATORIO: { source: "local", required: true },
        LOCAL_OPCIONAL: { source: "local" },
        SUPABASE_URL: { source: "platform" },
        EMAIL_ALLOWED_RECIPIENTS: { source: "local", required: true },
    };
    const readsByFunction = new Map([
        ["b", new Set(["GENERADO", "LOCAL_OPCIONAL", "SUPABASE_URL", "EMAIL_ALLOWED_RECIPIENTS"])],
        ["a", new Set(["GENERADO", "LOCAL_OBLIGATORIO", "SIN_PLAN"])],
    ]);
    const missing = (environment, names = []) => requiredSecretsMissing({
        readsByFunction, secretNames: new Set(names), planFor: (name) => plans[name], environment,
    });
    assert.deepEqual(missing("pruebas"), [
        { name: "EMAIL_ALLOWED_RECIPIENTS", functions: ["b"] },
        { name: "GENERADO", functions: ["a", "b"] },
        { name: "LOCAL_OBLIGATORIO", functions: ["a"] },
    ]);
    // Solo existe en pruebas: a producción no le falta.
    assert.deepEqual(missing("produccion", ["GENERADO", "LOCAL_OBLIGATORIO"]), []);
    // Con su respaldo presente no falta (2026-12-27: OAUTH_STATE_SECRET en producción, que lee GOOGLE_OAUTH_STATE_SECRET).
    plans.GENERADO = { source: "generated", fallback: "RESPALDO" };
    assert.deepEqual(missing("produccion", ["RESPALDO", "LOCAL_OBLIGATORIO"]), []);
    assert.deepEqual(missing("produccion", ["LOCAL_OBLIGATORIO"]).map((item) => item.name), ["GENERADO"]);
});

test("producción pide la copia de textos legales aunque el plan de pruebas la dé por opcional (2026-12-29)", async () => {
    // Faltaron en producción después de publicar: LEGAL_SYNC_SECRET es local(false) y LEGAL_SYNC_PEER_URL tiene valor
    // en el código, que solo vale desde pruebas. Con el código anterior, `missing("produccion")` daba [].
    const { FUNCTION_SECRET_PLAN } = await import("../../scripts/pruebas/project-setup-plan.mjs");
    const readsByFunction = new Map([["legal-terms-sync", new Set(["LEGAL_SYNC_SECRET", "LEGAL_SYNC_PEER_URL", "SUPABASE_URL"])]]);
    const missing = (environment, names = []) => requiredSecretsMissing({
        readsByFunction, secretNames: new Set(names), planFor: (name) => FUNCTION_SECRET_PLAN[name], environment,
    }).map((item) => item.name);
    assert.deepEqual([...REQUIRED_IN_PRODUCTION].sort(), ["LEGAL_SYNC_PEER_URL", "LEGAL_SYNC_SECRET"]);
    assert.deepEqual(missing("produccion"), ["LEGAL_SYNC_PEER_URL", "LEGAL_SYNC_SECRET"]);
    assert.deepEqual(missing("produccion", ["LEGAL_SYNC_SECRET"]), ["LEGAL_SYNC_PEER_URL"]);
    assert.deepEqual(missing("produccion", ["LEGAL_SYNC_SECRET", "LEGAL_SYNC_PEER_URL"]), []);
    // En pruebas siguen siendo opcionales: sin el secreto la copia se apaga, y la dirección la trae el código.
    assert.deepEqual(missing("pruebas"), []);
});

test("las funciones leen de verdad los secretos que producción exige: la guarda no está muerta", async () => {
    const { ENV_READ_PATTERN } = await import("../../scripts/pruebas/project-setup-plan.mjs");
    const reads = new Set();
    for (const file of ["supabase/functions/_shared/legal-terms-sync.ts", "supabase/functions/_shared/environment.ts"]) {
        for (const match of read(file).matchAll(new RegExp(ENV_READ_PATTERN.source, "g"))) reads.add(match[1]);
    }
    for (const name of REQUIRED_IN_PRODUCTION) assert.ok(reads.has(name), `${name}: ninguna función lo lee con ENV_READ_PATTERN`);
});

test("un secreto con respaldo en el plan lo lee así en todo el código", async () => {
    const { FUNCTION_SECRET_PLAN } = await import("../../scripts/pruebas/project-setup-plan.mjs");
    const { functionSources } = await import("../../scripts/pruebas/preparar-proyecto.mjs");
    const sources = functionSources(path.join(root, "supabase", "functions"));
    const withFallback = Object.entries(FUNCTION_SECRET_PLAN).filter(([, plan]) => plan.fallback);
    assert.ok(withFallback.length >= 1);
    for (const [name, plan] of withFallback) {
        let reads = 0;
        for (const source of sources) {
            for (const match of source.matchAll(new RegExp(`Deno\\.env\\.get\\("${name}"\\)(.{0,80})`, "g"))) {
                reads += 1;
                assert.match(match[1], new RegExp(`^\\s*\\?\\?\\s*Deno\\.env\\.get\\("${plan.fallback}"\\)`), `${name} se lee sin su respaldo ${plan.fallback}`);
            }
        }
        assert.ok(reads > 0, `${name}: nadie lo lee`);
    }
});

test("el orden de una publicación", () => {
    assert.deepEqual(PUBLISH_ORDER, ["migraciones", "funciones", "n8n", "app", "datos", "humo"]);
});

test("cada paso de datos es un script con ensayo que termina en «Nada pendiente.»", () => {
    const scripts = RELEASE_STEPS.filter((step) => step.kind === "script");
    assert.ok(scripts.length >= 3);
    for (const step of scripts) {
        const source = read(step.script);
        assert.match(source, /--apply/, `${step.script} escribe solo con --apply`);
        assert.ok(source.includes(NOTHING_PENDING) || /NOTHING_PENDING/.test(source), `${step.script} no imprime «${NOTHING_PENDING}»`);
        assert.match(source, /requireServiceContext\(\{ writes: apply \}\)/, `${step.script} pasa por el entorno y la rama`);
    }
    assert.deepEqual(scriptStepArgs(scripts[0], "pruebas"), [scripts[0].script, "--env=pruebas"]);
    assert.deepEqual(scriptStepArgs(scripts[0], "produccion", { apply: true }), [scripts[0].script, "--env=produccion", "--apply", "--confirmar-produccion"]);
    assert.throws(() => scriptStepArgs({ id: "x", kind: "manual" }, "pruebas"));
    assert.ok(RELEASE_STEPS.findIndex((step) => step.id === "espejo-historial") < RELEASE_STEPS.findIndex((step) => step.id === "una-etiqueta"),
        "el espejo va antes de una sola etiqueta, que no toca lo que está en el Historial");
});

test("un paso está hecho si su ensayo termina en la marca", () => {
    assert.equal(stepIsDone(`ENSAYO\n\n${NOTHING_PENDING}\n`), true);
    assert.equal(stepIsDone(`${NOTHING_PENDING}\nPendientes: 3`), false);
    assert.equal(stepIsDone(""), false);
    const manual = [{ id: "a", kind: "manual", done: { pruebas: true, produccion: false } }, { id: "b", kind: "script" }];
    assert.deepEqual(pendingManualSteps("produccion", manual).map((step) => step.id), ["a"]);
    assert.deepEqual(pendingManualSteps("pruebas", manual), []);
    assert.deepEqual(pendingDataSteps([{ id: "x", done: { pruebas: true } }, { id: "y" }], "pruebas").map((step) => step.id), ["y"]);
});

test("publicar lee las marcas que de verdad imprimen los generadores de n8n", () => {
    const publicar = read("scripts/publicar.mjs");
    for (const script of ["scripts/n8n_followup_campaigns_workflow.mjs", "scripts/n8n_technical_support_workflow.mjs"]) {
        const source = read(script);
        assert.ok(publicar.includes(script), `${script} en publicar`);
        assert.ok(source.includes("Ya está al día: nada que aplicar."), `${script}: falta «Ya está al día»`);
        assert.ok(source.includes("[dry-run] No se escribió nada."), `${script}: falta la marca del ensayo`);
    }
    assert.match(publicar, /UP_TO_DATE = "Ya está al día"/);
    // La marca de los pasos de datos se lee de stdout: el aviso del entorno sale por stderr (2026-12-27, el primer
    // ensayo dio «una-etiqueta: pendiente» con «Nada pendiente.» impreso).
    assert.match(publicar, /stepIsDone\(dryRun\.stdout\)/);
    assert.doesNotMatch(publicar, /stepIsDone\([^)]*\.output\)/);
    assert.match(publicar, /DRY_RUN_PLANNED = "\[dry-run\] No se escribió nada"/);
    // Escribir pasa por la regla única del entorno y la rama.
    assert.match(publicar, /resolveScriptEnvironment\(\{ writes: apply \}\)/);
    // En producción solo lee la Management API: las escrituras van por el CLI.
    assert.doesNotMatch(publicar, /management\.production\.(setSecrets|patchAuth|patchPostgrest)/);
});

// --- El espejo del Historial (supabase/functions/_shared/lead-history-mirror.ts) ---------------------------------

const jiti = createJiti(import.meta.url);
const { mirrorPendingHistory, MIRROR_BATCH_MAX } = jiti("../../supabase/functions/_shared/lead-history-mirror.ts");

/** Una base mínima: lo que usa el espejo de `lead_history_entries`. */
const fakeSupabase = (rows) => {
    const from = (table) => {
        assert.equal(table, "lead_history_entries");
        const filters = [];
        const state = { head: false, limit: Infinity, update: null };
        const builder = {
            select: (_columns, options = {}) => {
                state.head = Boolean(options.head);
                return builder;
            },
            update: (values) => {
                state.update = values;
                return builder;
            },
            eq: (column, value) => {
                filters.push((row) => row[column] === value);
                return builder;
            },
            is: (column, value) => {
                filters.push((row) => (row[column] ?? null) === value);
                return builder;
            },
            order: () => builder,
            limit: (count) => {
                state.limit = count;
                return builder;
            },
            then: (resolve) => {
                const matching = rows.filter((row) => filters.every((filter) => filter(row)));
                if (state.update) {
                    for (const row of matching) Object.assign(row, state.update);
                    return resolve({ error: null });
                }
                if (state.head) return resolve({ count: matching.length, error: null });
                return resolve({ data: matching.slice(0, state.limit).map((row) => ({ ...row })), error: null });
            },
        };
        return builder;
    };
    return { from };
};

test("el espejo marca lo que no tiene nada allá y deja pendiente lo que falló", async () => {
    const organizationId = "org-1";
    const entry = (id, conversation) => ({
        id, organization_id: organizationId, conversation_id: conversation, exit_label: "solicita_informacion",
        returned_at: null, chatwoot_synced_at: null,
    });
    const rows = [entry("e1", "-5"), entry("e2", "101"), entry("e3", "102"), { ...entry("e4", "103"), organization_id: "otro" }];
    const originalFetch = globalThis.fetch;
    const calls = [];
    globalThis.fetch = async (url) => {
        calls.push(String(url));
        // 101 se borró en Chatwoot; 102 da un error del servidor.
        return new Response("{}", { status: String(url).endsWith("/conversations/101") ? 404 : 500 });
    };
    try {
        const result = await mirrorPendingHistory({
            supabase: fakeSupabase(rows),
            access: { baseUrl: "https://chatwoot.invalid", accountId: 1, apiToken: "token-de-prueba" },
            organizationId,
            limit: 500,
            actorUserId: null,
        });
        assert.equal(result.synced, 2);
        assert.equal(result.failed, 1);
        assert.equal(result.remaining, 1);
        assert.equal(result.failures[0].conversationId, "102");
        assert.doesNotMatch(result.failures[0].message, /token-de-prueba/);
        assert.ok(rows.find((row) => row.id === "e1").chatwoot_synced_at, "un id negativo se marca sin ir a Chatwoot");
        assert.ok(rows.find((row) => row.id === "e2").chatwoot_synced_at, "una conversación borrada allá se marca");
        assert.equal(rows.find((row) => row.id === "e3").chatwoot_synced_at, null, "un error de Chatwoot no se marca");
        assert.equal(rows.find((row) => row.id === "e4").chatwoot_synced_at, null, "otro negocio no se toca");
        assert.ok(!calls.some((url) => url.includes("/conversations/-5")));
        assert.equal(MIRROR_BATCH_MAX, 50);
    } finally {
        globalThis.fetch = originalFetch;
    }
});

test("la acción de la app y el script de la subida usan el mismo espejo", () => {
    const api = read("supabase/functions/lead-workflow-api/index.ts");
    const script = read("scripts/sync_history_mirror.mjs");
    assert.match(api, /mirrorPendingHistory\(/);
    assert.doesNotMatch(api, /planHistoryMirror\(/, "la acción no repite el espejo");
    assert.match(script, /_shared\/lead-history-mirror\.ts/);
    assert.match(script, /actorUserId: null/);
});

test("n8n: cada flujo parte de su versión viva y se agrupan los que necesitan la misma cadena", async () => {
    const { firstReproducingStart, groupWorkflowPlans } = await import("../../scripts/lib/publish-plan.mjs");
    // La cadena entera, o sin los primeros si ya estaban aplicados; -1 si ninguna da lo versionado.
    assert.equal(firstReproducingStart(["a", "b", "c"], (chain) => chain.length === 3), 0);
    assert.equal(firstReproducingStart(["a", "b", "c"], (chain) => chain[0] === "b"), 1);
    assert.equal(firstReproducingStart(["a", "b"], () => false), -1);
    assert.equal(firstReproducingStart([], () => true), -1);

    // Lo normal: los dos flujos con la misma cadena, un solo despliegue.
    const both = groupWorkflowPlans([
        { key: "citas", base: "c1", files: ["p1", "p2"] },
        { key: "reuniones", base: "c1", files: ["p1", "p2"] },
    ]);
    assert.deepEqual(both, [{ keys: ["citas", "reuniones"], bases: ["c1"], files: ["p1", "p2"] }]);

    // Una corrida anterior escribió citas y falló en reuniones (el hallazgo de Codex en el PR #161): citas ya no
    // aparece y reuniones retoma su cadena sola.
    assert.deepEqual(groupWorkflowPlans([{ key: "reuniones", base: "c1", files: ["p1", "p2"] }]),
        [{ keys: ["reuniones"], bases: ["c1"], files: ["p1", "p2"] }]);

    // Cadenas distintas: un despliegue por flujo.
    assert.deepEqual(groupWorkflowPlans([
        { key: "citas", base: "c2", files: ["p2"] },
        { key: "reuniones", base: "c1", files: ["p1", "p2"] },
    ]).map((group) => group.keys), [["citas"], ["reuniones"]]);
});

test("n8n_guarded_deploy comprueba todos los flujos antes de escribir y acepta --solo", () => {
    const source = readFileSync(path.join(root, "scripts", "n8n_guarded_deploy.mjs"), "utf8");
    const firstPut = source.indexOf("await put(target, patched)");
    const checkLoop = source.indexOf("const checked = [];");
    const exitWhenDry = source.indexOf("if (!apply) return;");
    assert.ok(checkLoop > 0 && exitWhenDry > checkLoop && firstPut > exitWhenDry,
        "la escritura va después de comprobar todos los flujos");
    assert.match(source, /arg\("solo"\)/);
    const publisher = readFileSync(path.join(root, "scripts", "publicar.mjs"), "utf8");
    assert.match(publisher, /--solo=\$\{group\.keys\.join\(","\)\}/);
});

test("los scripts que corre publicar no salen con process.exit() después de usar la red", () => {
    // En Windows, Node 24 aborta al salir si process.exit() llega mientras se cierra una conexión de fetch
    // («Assertion failed: !(handle->flags & UV_HANDLE_CLOSING)», código 3221226505). El 2026-12-27 el ensayo del
    // espejo del Historial imprimía «Nada pendiente.» y publicar leía el aborto como un fallo. Se sale fijando
    // process.exitCode; solo se tolera un código distinto de 0 en un camino de error, donde abortar también es fallar.
    const publisher = read("scripts/publicar.mjs");
    const generators = [...publisher.matchAll(/script: "(scripts\/[^"]+\.mjs)"/g)].map((match) => match[1]);
    assert.ok(generators.length >= 2, "publicar.mjs ya no lista sus generadores como antes: actualiza esta prueba");
    const scripts = [
        "scripts/publicar.mjs",
        "scripts/n8n_guarded_deploy.mjs",
        "scripts/ops/probe-service-caller-auth.mjs",
        "scripts/verify-n8n.mjs",
        "scripts/deploy-staging.mjs",
        "scripts/deploy-production.mjs",
        ...generators,
        ...RELEASE_STEPS.filter((step) => step.kind === "script").map((step) => step.script),
    ];
    const withoutComments = (source) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
    for (const file of scripts) {
        const source = withoutComments(read(file));
        const firstAwait = source.search(/\bawait\s/);
        if (firstAwait < 0) continue;
        for (const match of source.slice(firstAwait).matchAll(/process\.exit\(([^)]*)\)/g)) {
            assert.match(match[1].trim(), /^[1-9]\d*$/,
                `${file}: process.exit(${match[1]}) después de usar la red. Fija process.exitCode y deja que termine solo.`);
        }
    }
});
