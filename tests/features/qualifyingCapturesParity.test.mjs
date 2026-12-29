/**
 * Las capturas del árbol de preguntas filtro tienen que decir lo mismo en CUATRO
 * sitios, y ninguno de ellos importa de los otros.
 *
 * La cadena completa de una captura es:
 *   editor (elige la variable)
 *     -> compilador (la declara y le pone su línea en PLANTILLA_CONFIRMACION)
 *       -> n8n (busca esa línea por ETIQUETA EXACTA)
 *         -> Chatwoot (escribe el atributo con ESE nombre)
 *
 * Si cualquiera de los cuatro se desalinea, el dato se pierde **sin ningún
 * error**: el modelo escribe la línea, n8n busca otra etiqueta y no la
 * encuentra, y el atributo queda vacío. Eso es exactamente lo que pasó con
 * `producto` en reuniones (N8N_WORKFLOW.md §23) y lo que este test evita.
 *
 * El editor vive en `shared/ui` y no puede importar de `domain/`; el
 * provisioning es Deno. Por eso las listas están duplicadas a propósito y lo que
 * se comprueba aquí es que digan lo mismo.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const dominio = jiti("../../src/domain/bre/qualifyingTree.ts");
const espejo = jiti("../../supabase/functions/_shared/qualifying-tree.ts");

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const leer = (relativo) => readFileSync(path.join(raiz, relativo), "utf8");

const test = (nombre, fn) => {
    try {
        fn();
        console.log(`ok - ${nombre}`);
    } catch (error) {
        console.error(`not ok - ${nombre}`);
        console.error(error);
        process.exitCode = 1;
    }
};

const PERSISTIDAS = dominio.QUALIFYING_PERSISTED_CAPTURES;

test("el espejo Deno declara las mismas capturas persistidas", () => {
    assert.deepEqual(
        espejo.QUALIFYING_PERSISTED_CAPTURES.map((e) => ({ ...e })),
        PERSISTIDAS.map((e) => ({ ...e })),
    );
});

test("toda captura persistida es una variable válida del árbol", () => {
    for (const entrada of PERSISTIDAS) {
        assert.ok(
            dominio.QUALIFYING_CAPTURE_VARIABLES.includes(entrada.variable),
            `${entrada.variable} no está en la lista blanca del árbol`,
        );
    }
});

test("lead_clasificacion NO se persiste: la confirmación la lee el cliente", () => {
    // Es el fit comercial A/B/C que el prompt marca "No mostrar al usuario".
    // Si alguien la añade a PERSISTIDAS, acabaría escrita en el mensaje que
    // recibe el cliente.
    assert.ok(dominio.QUALIFYING_CAPTURE_VARIABLES.includes("lead_clasificacion"));
    assert.ok(!PERSISTIDAS.some((e) => e.variable === "lead_clasificacion"));
});

test("el editor ya no ofrece guardar respuestas en la ficha, pero conserva lo guardado", () => {
    // 2026-12-21: se quitó «Guardar en la ficha del lead (avanzado)». Los valores existentes no se borran:
    // la pantalla no los toca y viajan intactos con el árbol.
    const wizard = leer("src/shared/ui/qualifying-flow/QuestionWizard.tsx");
    assert.doesNotMatch(wizard, /Guardar en la ficha del lead|QUALIFYING_PERSISTED_CAPTURES/);
    assert.doesNotMatch(wizard, /captureValue:\s*null|captureVariable:\s*value/);
});

test("cada captura persistida tiene su atributo en el catálogo de Chatwoot", () => {
    const fuente = leer("supabase/functions/_shared/chatwoot-provisioning.ts");
    const bloque = fuente.slice(
        fuente.indexOf("export const SIMPLIA_CONTACT_ATTRIBUTES"),
        fuente.indexOf("];", fuente.indexOf("export const SIMPLIA_CONTACT_ATTRIBUTES")),
    );
    const claves = [...bloque.matchAll(/\{\s*key:\s*"([a-z_]+)"/g)].map((m) => m[1]);
    for (const entrada of PERSISTIDAS) {
        assert.ok(
            claves.includes(entrada.contactAttribute),
            `falta el atributo de contacto "${entrada.contactAttribute}" para ${entrada.variable}`,
        );
    }
});

test("las etiquetas son únicas: n8n las busca por texto", () => {
    const etiquetas = PERSISTIDAS.map((e) => e.label.toLowerCase());
    assert.equal(new Set(etiquetas).size, etiquetas.length);
});

test("qualifyingCapturedVariables devuelve solo lo que el árbol llena", () => {
    const arbol = {
        config: { enabled: true, maxQuestionsPerConversation: 3 },
        questions: [
            {
                nodeKey: "p1", question: "¿Qué buscas?", isRoot: true, isRequired: true,
                answerKind: "single_choice",
                options: [
                    { optionKey: "o1", label: "A", outcome: "end_branch", captureVariable: "producto_interes", captureValue: "A" },
                    { optionKey: "o2", label: "B", outcome: "end_branch" },
                ],
            },
            {
                nodeKey: "p2", question: "¿Presupuesto?", isRoot: false, isRequired: false,
                answerKind: "free_text", captureVariable: "rango_inversion", options: [],
            },
        ],
    };
    assert.deepEqual(dominio.qualifyingCapturedVariables(arbol), ["producto_interes", "rango_inversion"]);
});

test("el orden lo fija la lista blanca, no el árbol", () => {
    // Si dependiera del orden de las preguntas, mover una pregunta cambiaría la
    // plantilla de confirmación y `computeChangedBlocks` reportaría un cambio
    // falso en cada reordenación.
    const alReves = {
        config: { enabled: true, maxQuestionsPerConversation: 3 },
        questions: [
            { nodeKey: "p1", question: "¿Presupuesto?", isRoot: true, isRequired: false, answerKind: "free_text", captureVariable: "rango_inversion", options: [] },
            {
                nodeKey: "p2", question: "¿Qué buscas?", isRoot: false, isRequired: false, answerKind: "single_choice",
                options: [
                    { optionKey: "o1", label: "A", outcome: "end_branch", captureVariable: "producto_interes", captureValue: "A" },
                    { optionKey: "o2", label: "B", outcome: "end_branch" },
                ],
            },
        ],
    };
    assert.deepEqual(dominio.qualifyingCapturedVariables(alReves), ["producto_interes", "rango_inversion"]);
});

test("un árbol desactivado no captura nada", () => {
    assert.deepEqual(dominio.qualifyingCapturedVariables(dominio.emptyQualifyingTree()), []);
    assert.deepEqual(dominio.qualifyingCapturedVariables(null), []);
});
