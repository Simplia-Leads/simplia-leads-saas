/**
 * Guarda del documento legal SL-LEGAL-001 v1.0.
 *
 * Tres cosas que sólo se rompen en producción si nadie las vigila:
 *   1. El texto publicado en public.terms_documents deja de coincidir con el
 *      documento controlado del repositorio (alguien edita el .md y olvida
 *      regenerar la migración, o edita la migración a mano).
 *   2. El texto exacto de la casilla de aceptación (SL-LEGAL-001 §48/§49) se
 *      separa entre el frontend que lo muestra y la Edge Function que lo guarda
 *      como evidencia.
 *   3. El renderizador del contrato vuelve a partir cada ítem numerado en su
 *      propia lista, que es lo que pasaba con listas separadas por línea en
 *      blanco: decenas de listas de un elemento, todas renumeradas "1.".
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import createJiti from "jiti";
import {
    TERMS_CODE,
    TERMS_MIGRATION_PATH,
    TERMS_SOURCE_PATH,
    TERMS_TITLE,
    TERMS_VERSION,
    normalizeTermsSource,
    readTermsContent,
} from "../../scripts/legal/terms-source.mjs";

const jiti = createJiti(import.meta.url);
const { parseTermsBlocks, parseTermsInline } = jiti("../../src/features/payments-onboarding/model/termsBlocks.ts");
const { TERMS_ACCEPTANCE_CHECKBOX_TEXT: frontendCheckboxText } = jiti("../../src/domain/billing/termsAcceptance.ts");
const { TERMS_ACCEPTANCE_CHECKBOX_TEXT: backendCheckboxText } = jiti("../../supabase/functions/_shared/terms-acceptance.ts");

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

// Git puede materializar la migración con CRLF en Windows; el contrato compara
// contenido legal, no la convención de salto de línea del checkout local.
const migrationSql = readFileSync(TERMS_MIGRATION_PATH, "utf8").replace(/\r\n?/g, "\n");
const sourceRaw = readFileSync(TERMS_SOURCE_PATH, "utf8");
const termsContent = readTermsContent();

const migrationContent = (() => {
    const start = migrationSql.indexOf("$terms$");
    const end = migrationSql.lastIndexOf("$terms$");
    assert.notEqual(start, -1, "la migración debe usar el literal $terms$");
    assert.notEqual(start, end, "la migración debe cerrar el literal $terms$");
    return migrationSql.slice(start + "$terms$".length, end);
})();

test("la migración publica exactamente el documento controlado del repositorio", () => {
    assert.equal(migrationContent.trim(), termsContent.trim());
});

test("la migración publica el código, versión y título esperados", () => {
    assert.ok(migrationSql.includes(`'${TERMS_CODE}',\n    '${TERMS_VERSION}'`));
    assert.ok(migrationSql.includes(TERMS_TITLE));
    // Archivar la versión anterior es lo que hace que getActiveTerms devuelva ésta.
    assert.match(migrationSql, /update public\.terms_documents\s+set status = 'archived'/);
});

test("la normalización convierte las secciones en negrita en encabezados y quita el H1", () => {
    const normalized = normalizeTermsSource(sourceRaw);
    assert.ok(normalized.startsWith("**Versión:**"), "el H1 duplicaba el título que ya pinta la UI");
    assert.ok(normalized.includes("\n## 1. Definiciones\n"));
    assert.ok(normalized.includes("\n## 7. Pago inicial, comprobantes y activación\n"));
    // La sección 18 viene con doble espacio tras el punto en el documento original.
    assert.ok(normalized.includes("\n## 18. Uso de inteligencia artificial\n"));
    assert.ok(normalized.includes("\n## 49. Registro mínimo de aceptación\n"));
    assert.equal(normalized.match(/^## \d+\. /gm).length, 49);
    assert.equal(normalized.match(/^\*\*\d+\. /gm), null);
});

test("el contrato conserva las cláusulas de las que depende la operación", () => {
    for (const clause of [
        "Ley Orgánica de Protección de Datos Personales",
        "cinco días hábiles",
        "treinta días calendario",
        "1793224254001",
    ]) {
        assert.ok(termsContent.includes(clause), `falta la cláusula: ${clause}`);
    }
});

test("el texto de la casilla de aceptación es idéntico en el frontend y en la Edge Function", () => {
    assert.equal(frontendCheckboxText, backendCheckboxText);
    // Es el texto que fija la sección 48 del contrato.
    assert.ok(termsContent.includes(frontendCheckboxText));
});

test("parseTermsBlocks mantiene una sola lista aunque los ítems estén separados por líneas en blanco", () => {
    const blocks = parseTermsBlocks("## 5. Declaración\n\nEl usuario declara que:\n\n1. Uno.\n\n2. Dos.\n\n3. Tres.\n\nCierre del bloque.\n");
    const lists = blocks.filter((block) => block.type === "list");
    assert.equal(lists.length, 1);
    assert.deepEqual(lists[0].items, ["Uno.", "Dos.", "Tres."]);
    assert.equal(blocks.filter((block) => block.type === "heading").length, 1);
    assert.equal(blocks.filter((block) => block.type === "paragraph").length, 2);
});

test("parseTermsInline conserva la negrita de las definiciones", () => {
    assert.deepEqual(parseTermsInline("**Cliente**: persona que contrata."), [
        { text: "Cliente", bold: true },
        { text: ": persona que contrata.", bold: false },
    ]);
    assert.deepEqual(parseTermsInline("Sin negrita."), [{ text: "Sin negrita.", bold: false }]);
});

test("el documento real se renderiza como 49 secciones legibles", () => {
    const blocks = parseTermsBlocks(termsContent);
    assert.equal(blocks.filter((block) => block.type === "heading").length, 49);
    // Cada lista real del contrato tiene más de un ítem; una lista de uno sería
    // la regresión de renumeración que este test vigila.
    const lists = blocks.filter((block) => block.type === "list");
    assert.ok(lists.length > 20, `se esperaban listas del contrato, hay ${lists.length}`);
    assert.equal(lists.filter((list) => list.items.length < 2).length, 0);
});
