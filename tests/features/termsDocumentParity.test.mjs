/**
 * Guarda de los documentos legales controlados (SL-LEGAL-001 general y la variante
 * del Programa FUNDADOR100). Corre las mismas comprobaciones sobre cada entrada de
 * TERMS_DOCUMENTS (scripts/legal/terms-source.mjs); tres cosas que sólo se rompen en
 * producción si nadie las vigila:
 *   1. El texto publicado en public.terms_documents deja de coincidir con el
 *      documento controlado del repositorio (alguien edita el .md y olvida
 *      regenerar la migración, o edita la migración a mano).
 *   2. El texto exacto de la casilla de aceptación (SL-LEGAL-001 §48/§49) se
 *      separa entre el frontend que lo muestra y la Edge Function que lo guarda
 *      como evidencia.
 *   3. El renderizador del contrato vuelve a partir cada ítem numerado en su
 *      propia lista, que es lo que pasaba con listas separadas por línea en
 *      blanco (o, en el documento convertido de .docx, con un renglón de
 *      continuación envuelto por pandoc): decenas de listas de un elemento,
 *      todas renumeradas "1.".
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import createJiti from "jiti";
import { TERMS_DOCUMENTS, readDocumentContent } from "../../scripts/legal/terms-source.mjs";

const jiti = createJiti(import.meta.url);
const { parseTermsBlocks, parseTermsInline } = jiti("../../src/domain/legal/termsBlocks.ts");
const frontendAcceptance = jiti("../../src/domain/billing/termsAcceptance.ts");
const backendAcceptance = jiti("../../supabase/functions/_shared/terms-acceptance.ts");
const { TERMS_ACCEPTANCE_CHECKBOX_TEXT: frontendCheckboxText } = frontendAcceptance;
const { TERMS_ACCEPTANCE_CHECKBOX_TEXT: backendCheckboxText } = backendAcceptance;
/** Casilla por documento: la del checkout (SL-LEGAL-001) y la de SQL calificado (SL-LEGAL-002 §11). */
const ACCEPTANCE_CHECKBOXES = { sql: frontendAcceptance.SQL_TERMS_ACCEPTANCE_CHECKBOX_TEXT };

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

test("el texto de la casilla de aceptación es idéntico en el frontend y en la Edge Function", () => {
    assert.equal(frontendCheckboxText, backendCheckboxText);
    assert.equal(frontendAcceptance.SQL_TERMS_ACCEPTANCE_CHECKBOX_TEXT, backendAcceptance.SQL_TERMS_ACCEPTANCE_CHECKBOX_TEXT);
    assert.equal(frontendAcceptance.SQL_TERMS_DOCUMENT_CODE, backendAcceptance.SQL_TERMS_DOCUMENT_CODE);
    // El `code` de la constante tiene que ser el que publica la migración, o la app pediría aceptar un documento
    // que no existe y la frontera de cobro nunca se abriría.
    assert.ok(TERMS_DOCUMENTS.some((doc) => doc.code === frontendAcceptance.SQL_TERMS_DOCUMENT_CODE));
});

test("TERMS_DOCUMENTS no repite code ni migrationPath entre documentos", () => {
    const codes = TERMS_DOCUMENTS.map((doc) => doc.code);
    assert.equal(new Set(codes).size, codes.length, "code duplicado entre documentos");
    const paths = TERMS_DOCUMENTS.map((doc) => doc.migrationPath);
    assert.equal(new Set(paths).size, paths.length, "migrationPath duplicado entre documentos");
});

for (const doc of TERMS_DOCUMENTS) {
    // Git puede materializar la migración con CRLF en Windows; el contrato compara
    // contenido legal, no la convención de salto de línea del checkout local.
    const migrationSql = readFileSync(doc.migrationPath, "utf8").replace(/\r\n?/g, "\n");
    const termsContent = readDocumentContent(doc);

    const migrationContent = (() => {
        const start = migrationSql.indexOf("$terms$");
        const end = migrationSql.lastIndexOf("$terms$");
        assert.notEqual(start, -1, `${doc.key}: la migración debe usar el literal $terms$`);
        assert.notEqual(start, end, `${doc.key}: la migración debe cerrar el literal $terms$`);
        return migrationSql.slice(start + "$terms$".length, end);
    })();

    test(`${doc.key}: la migración publica exactamente el documento controlado del repositorio`, () => {
        assert.equal(migrationContent.trim(), termsContent.trim());
    });

    test(`${doc.key}: la migración publica el código, versión y título esperados`, () => {
        assert.ok(migrationSql.includes(`'${doc.code}',\n    '${doc.version}'`));
        assert.ok(migrationSql.includes(doc.title));
        // Archivar la versión anterior es lo que hace que getActiveTerms devuelva ésta.
        assert.match(migrationSql, /update public\.terms_documents\s+set status = 'archived'/);
    });

    test(`${doc.key}: la normalización deja exactamente ${doc.numberedSections} encabezados "## N." numerados`, () => {
        const matches = termsContent.match(/^## \d+\. /gm);
        assert.ok(matches, "no se encontró ningún encabezado numerado");
        assert.equal(matches.length, doc.numberedSections);
    });

    test(`${doc.key}: el contrato conserva las cláusulas de las que depende la operación`, () => {
        for (const clause of doc.requiredClauses) {
            assert.ok(termsContent.includes(clause), `falta la cláusula: ${clause}`);
        }
    });

    test(`${doc.key}: el documento incluye el texto exacto de su casilla de aceptación`, () => {
        if (doc.checkoutCheckbox) assert.ok(termsContent.includes(frontendCheckboxText), "falta la casilla del checkout");
        if (doc.acceptanceCheckbox) {
            const expected = ACCEPTANCE_CHECKBOXES[doc.acceptanceCheckbox];
            assert.ok(expected, `no hay constante para la casilla "${doc.acceptanceCheckbox}"`);
            assert.ok(termsContent.includes(expected), "el documento no contiene su propia casilla");
        }
        assert.ok(doc.checkoutCheckbox || doc.acceptanceCheckbox, "todo documento declara qué casilla lo acepta");
    });

    test(`${doc.key}: parseTermsBlocks mantiene una sola lista aunque los ítems estén separados por líneas en blanco`, () => {
        const blocks = parseTermsBlocks("## 5. Declaración\n\nEl usuario declara que:\n\n1. Uno.\n\n2. Dos.\n\n3. Tres.\n\nCierre del bloque.\n");
        const lists = blocks.filter((block) => block.type === "list");
        assert.equal(lists.length, 1);
        assert.deepEqual(lists[0].items, ["Uno.", "Dos.", "Tres."]);
        assert.equal(blocks.filter((block) => block.type === "heading").length, 1);
        assert.equal(blocks.filter((block) => block.type === "paragraph").length, 2);
    });

    test(`${doc.key}: el documento real se renderiza como ${doc.numberedSections} secciones legibles, sin listas huérfanas de un ítem`, () => {
        const blocks = parseTermsBlocks(termsContent);
        const headings = blocks.filter((block) => block.type === "heading" && block.level === 2);
        assert.equal(headings.length, doc.numberedSections,
            `se esperaban ${doc.numberedSections} headings de nivel 2, hay ${headings.length}`);
        const lists = blocks.filter((block) => block.type === "list");
        assert.ok(lists.length >= 2, `se esperaban listas del documento, hay ${lists.length}`);
        // Una lista de un solo ítem es la señal de que un renglón de continuación
        // (wrap) se desprendió de su lista y quedó como párrafo huérfano.
        assert.equal(lists.filter((list) => list.items.length < 2).length, 0);
    });
}

test("parseTermsInline conserva la negrita de las definiciones", () => {
    assert.deepEqual(parseTermsInline("**Cliente**: persona que contrata."), [
        { text: "Cliente", bold: true },
        { text: ": persona que contrata.", bold: false },
    ]);
    assert.deepEqual(parseTermsInline("Sin negrita."), [{ text: "Sin negrita.", bold: false }]);
});
