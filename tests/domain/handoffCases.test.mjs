/**
 * Los casos que llegan a un asesor, listados en Operación (fase 3 del rediseño, 2026-12-01).
 *
 * Corre contra los árboles REALES de todos los negocios (`tests/conversation/fixtures/real/`), igual que las
 * invariantes del asistente: si un árbol nuevo rompe la lista, se ve aquí y no en la pantalla del cliente.
 *
 * Decisiones que fija:
 *   · Cada ruta del árbol publicado que termina en «pasar al equipo» es un caso; las que califican o descalifican no.
 *   · Los casos del motor (pedir una persona, aceptar el aviso, la promesa del asistente, fallos) salen siempre.
 *   · Nunca se menciona la herramienta de mensajería (pedido explícito del dueño).
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const here = path.dirname(fileURLToPath(import.meta.url));
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(here, "..", "..", "src") } });
const { ALWAYS_HANDOFF_CASES, buildHandoffCases, parsePublishedTree } = jiti("../../src/domain/bre/handoffCases.ts");
const { enumerateQualifyingRoutes } = jiti("../../src/domain/bre/qualifyingRoutes.ts");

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

const fixturesDir = path.join(here, "..", "conversation", "fixtures", "real");
const fixtures = fs.readdirSync(fixturesDir)
    .filter((file) => file.endsWith(".json"))
    .map((file) => ({ file, data: JSON.parse(fs.readFileSync(path.join(fixturesDir, file), "utf8")) }));

test("hay árboles reales para probar", () => {
    assert.ok(fixtures.length > 0);
});

for (const { file, data } of fixtures) {
    test(`${file}: cada ruta que pasa al equipo es un caso, y los del motor salen siempre`, () => {
        const cases = buildHandoffCases({ published: true, tree: data.tree });
        const tree = parsePublishedTree(data.tree);
        const expectedTree = tree?.config.enabled
            ? enumerateQualifyingRoutes(tree).routes.filter((route) => route.result === "handoff").length
            : 0;
        assert.equal(cases.filter((item) => item.id.startsWith("tree_") && item.id !== "tree_more").length, expectedTree);
        for (const always of ALWAYS_HANDOFF_CASES.filter((item) => item.id !== "handoff_no_engine")) {
            assert.ok(cases.some((item) => item.id === always.id), `${file}: falta ${always.id}`);
        }
        assert.equal(new Set(cases.map((item) => item.id)).size, cases.length, "ids únicos");
        assert.doesNotMatch(JSON.stringify(cases), /chatwoot/i, "nunca se menciona la herramienta de mensajería");
    });
}

test("sin versión publicada no hay casos del árbol, pero sí el aviso de que toda petición llega al equipo", () => {
    const cases = buildHandoffCases({ published: false, tree: fixtures[0].data.tree });
    assert.equal(cases.some((item) => item.source === "tree"), false);
    assert.ok(cases.some((item) => item.id === "handoff_no_engine"));
});

test("una instantánea rota no rompe la lista: quedan los casos del motor", () => {
    for (const broken of [null, {}, { config: {}, questions: "x" }, { config: { enabled: true }, questions: [{ nodeKey: 1 }] }]) {
        const cases = buildHandoffCases({ published: true, tree: broken });
        assert.equal(cases.length, ALWAYS_HANDOFF_CASES.length - 1);
    }
});

test("la oferta de contacto aparece solo si el negocio la encendió", () => {
    const tree = { config: { enabled: false, offerContactEnabled: true }, questions: [] };
    assert.ok(buildHandoffCases({ published: true, tree }).some((item) => item.id === "contact_offer"));
    const off = { config: { enabled: false, offerContactEnabled: false }, questions: [] };
    assert.equal(buildHandoffCases({ published: true, tree: off }).some((item) => item.id === "contact_offer"), false);
});
