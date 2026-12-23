/**
 * /admin → Legal (decisión del dueño, 2026-12-23): editar los textos legales con vista previa, «¿Estás seguro?» y el
 * código de doble autenticación; cada guardado publica una versión nueva al instante y archiva la anterior.
 *
 * Guarda:
 * - la regla de qué se puede publicar es la misma en la pantalla y en el servidor (copia exacta TS ↔ Deno);
 * - la tabla `terms_documents` solo se escribe por la función SQL de publicar (service_role), nunca desde el navegador;
 * - publicar exige el step-up atado al texto exacto, con el mismo payload en el cliente y en el servidor;
 * - la barra de formato produce lo que entiende el lector de los contratos.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (relative) => readFileSync(path.join(root, relative), "utf8").replace(/\r\n/g, "\n");
const jiti = createJiti(import.meta.url);

const editor = jiti("../../src/domain/legal/termsEditor.ts");
const formatting = jiti("../../src/features/admin/model/termsEditorFormatting.ts");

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

test("la regla es copia exacta en el navegador y en la función (TS ↔ Deno)", () => {
    assert.equal(read("src/domain/legal/termsEditor.ts"), read("supabase/functions/_shared/terms-editor.ts"));
});

test("los cuatro documentos que aceptan los clientes se editan; ninguno más", () => {
    assert.deepEqual(editor.EDITABLE_TERMS_DOCUMENTS.map((document) => document.code).sort(),
        ["SL-LEGAL-TRIAL", "simplialeads-fundador100", "simplialeads-mvp", "simplialeads-sql-calificado"]);
    assert.equal(editor.editableTermsDocument("otro"), null);
    for (const code of ["simplialeads-mvp", "simplialeads-fundador100"]) {
        assert.equal(editor.editableTermsDocument(code).requiresCheckoutPhrase, true, code);
    }
});

test("la versión siguiente sube el último número", () => {
    assert.equal(editor.nextTermsVersion("1.2"), "1.3");
    assert.equal(editor.nextTermsVersion("1.9"), "1.10");
    assert.equal(editor.nextTermsVersion("2"), "2.1");
    assert.equal(editor.nextTermsVersion("x"), "1.0");
    assert.ok(editor.compareTermsVersions("1.10", "1.9") > 0, "1.10 va después de 1.9");
    assert.equal(editor.compareTermsVersions("1.2", "1.2.0"), 0);
});

const PHRASE = "Acepto los Términos";
const current = { version: "1.2", title: "Términos", contentMd: `## 1. Objeto\n\nTexto. ${PHRASE}\n\n## 2. Pagos\n\nMás.` };
const valid = { code: "simplialeads-mvp", version: "1.3", title: "Términos", contentMd: `${current.contentMd}\n\nUn párrafo nuevo.`, reason: "Se aclara el pago" };

test("una versión válida se puede publicar", () => {
    assert.equal(editor.termsDraftError(valid, current, PHRASE), null);
});

test("no se publica una versión igual o menor, sin motivo, sin cambios o sin la frase del checkout", () => {
    assert.match(editor.termsDraftError({ ...valid, version: "1.2" }, current, PHRASE), /mayor que la vigente/);
    assert.match(editor.termsDraftError({ ...valid, version: "1.1" }, current, PHRASE), /mayor que la vigente/);
    assert.match(editor.termsDraftError({ ...valid, version: "v1.3" }, current, PHRASE), /números y puntos/);
    assert.match(editor.termsDraftError({ ...valid, reason: "" }, current, PHRASE), /qué cambió/);
    assert.match(editor.termsDraftError({ ...valid, contentMd: current.contentMd }, current, PHRASE), /No hay cambios/);
    assert.match(editor.termsDraftError({ ...valid, contentMd: "## 1. Objeto\n\nSin la frase." }, current, PHRASE), /frase de la casilla/);
    assert.match(editor.termsDraftError({ ...valid, contentMd: "   " }, current, PHRASE), /vacío/);
    // El de SQL calificado no lleva la frase del checkout.
    assert.equal(editor.termsDraftError({ ...valid, code: "simplialeads-sql-calificado", contentMd: "## 1. Qué es\n\nOtro." }, current, PHRASE), null);
});

test("avisa (sin impedir) si se pierden secciones numeradas", () => {
    assert.deepEqual(editor.termsDraftWarnings({ contentMd: valid.contentMd }, current), []);
    const fewer = editor.termsDraftWarnings({ contentMd: "## 1. Objeto\n\nSolo una." }, current);
    assert.equal(fewer.length, 1);
    assert.match(fewer[0], /2 secciones numeradas y esta tiene 1/);
    assert.equal(editor.termsDraftWarnings({ contentMd: "Sin secciones." }, current).length, 2);
});

test("negrita: pone y quita los ** de lo seleccionado, sin tocar los espacios de los bordes", () => {
    const text = "Hola mundo bonito";
    const bold = formatting.toggleBold({ text, start: 5, end: 11 });
    assert.equal(bold.text, "Hola **mundo** bonito");
    assert.equal(bold.text.slice(bold.start, bold.end), "**mundo** ");
    assert.equal(formatting.toggleBold({ text: "Hola **mundo** bonito", start: 7, end: 12 }).text, "Hola mundo bonito");
    assert.equal(formatting.toggleBold({ text: "Hola **mundo** bonito", start: 5, end: 14 }).text, "Hola mundo bonito");
    const empty = formatting.toggleBold({ text: "A", start: 1, end: 1 });
    assert.equal(empty.text, "A**texto en negrita**");
    assert.equal(empty.text.slice(empty.start, empty.end), "texto en negrita");
});

test("títulos y listas reemplazan el prefijo de cada línea seleccionada", () => {
    const text = "Intro\nuno\n- dos\n## tres\nfin";
    const start = text.indexOf("uno");
    const end = text.indexOf("## tres") + "## tres".length;
    assert.equal(formatting.formatLines({ text, start, end }, "numbered").text, "Intro\n1. uno\n2. dos\n3. tres\nfin");
    assert.equal(formatting.formatLines({ text, start, end }, "bullet").text, "Intro\n- uno\n- dos\n- tres\nfin");
    assert.equal(formatting.formatLines({ text, start, end }, "paragraph").text, "Intro\nuno\ndos\ntres\nfin");
    assert.equal(formatting.formatLines({ text: "Pagos", start: 2, end: 2 }, "section").text, "## Pagos");
});

test("párrafo nuevo deja una línea en blanco, que es lo que el lector entiende como párrafo", () => {
    const result = formatting.insertParagraphBreak({ text: "Uno. Dos.", start: 5, end: 5 });
    assert.equal(result.text, "Uno.\n\nDos.");
    assert.equal(result.start, 6);
    assert.equal(formatting.insertParagraphBreak({ text: "Uno.\n\nDos.", start: 6, end: 6 }).text, "Uno.\n\nDos.");
});

test("terms_documents solo se escribe por la función de publicar, que solo puede llamar service_role", () => {
    const sql = read("supabase/migrations/20261223140000_admin_publish_terms_document.sql");
    assert.match(sql, /drop policy if exists terms_documents_admin_all on public\.terms_documents;/);
    assert.match(sql, /revoke insert, update, delete, truncate on table public\.terms_documents from anon, authenticated;/);
    assert.match(sql, /security definer/);
    assert.match(sql, /for update;/, "bloquea la versión vigente: dos publicaciones a la vez no dejan dos vigentes");
    assert.match(sql, /revoke all on function public\.admin_publish_terms_document\([^)]*\) from public, anon, authenticated;/);
    assert.match(sql, /grant execute on function public\.admin_publish_terms_document\([^)]*\) to service_role;/);
    assert.doesNotMatch(sql, /grant [^;]*(insert|update|delete)[^;]* on [^;]*terms_documents[^;]* to (anon|authenticated)/i);
});

test("publicar exige la capacidad interna y el step-up atado al texto exacto", () => {
    const server = read("supabase/functions/organization-integrations-api/index.ts");
    for (const action of ["admin_list_terms_documents", "admin_get_terms_document", "admin_publish_terms_document"]) {
        assert.match(server, new RegExp(`${action}: \\["manage_legal_documents"\\]`), action);
    }
    const publish = server.slice(server.indexOf('action === "admin_publish_terms_document"'));
    const stepUp = publish.indexOf("requireVerifiedStepUp(");
    const rpc = publish.indexOf('.rpc("admin_publish_terms_document"');
    assert.ok(stepUp > 0 && rpc > stepUp, "el step-up se verifica antes de publicar");
    assert.match(publish.slice(stepUp, rpc), /actionType: "publish_terms_document"/);
    assert.match(publish.slice(stepUp, rpc), /payload: \{ code, baseDocumentId, version, title, contentMd \}/);
    const client = read("src/infrastructure/supabase/LegalDocumentsAdminClient.ts");
    const clientPayload = client.slice(client.indexOf("export const publishTermsStepUpPayload"), client.indexOf("export const listLegalDocuments"));
    assert.deepEqual([...clientPayload.matchAll(/^\s+(\w+): input\./gm)].map((match) => match[1]), ["code", "baseDocumentId", "version", "title", "contentMd"]);
    const dialog = read("src/features/admin/ui/legal/TermsDocumentEditorDialog.tsx");
    assert.match(dialog, /actionType: "publish_terms_document"/);
    assert.match(dialog, /¿Estás seguro de guardar los cambios\?/);
});

test("la pestaña Legal solo aparece con la capacidad manage_legal_documents", () => {
    const page = read("src/features/admin/ui/AdminPortalPage.tsx");
    assert.match(page, /const canSeeLegal = hasInternalCapability\(internalRoles, "manage_legal_documents"\);/);
    assert.match(page, /\{canSeeLegal && <TabsTrigger value="legal">Legal<\/TabsTrigger>\}/);
});
