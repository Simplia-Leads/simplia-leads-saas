// El editor de plantillas revisa cada cambio del texto, no la tecla (Codex, PR #174): el teclado del celular (Gboard en
// Android) borra sin mandar «Borrar», y antes «[nombre» se guardaba y le llegaba al cliente tal cual. La regla pura y
// sus casos están en tests/domain/templateVariables.test.mjs; aquí se fija que el componente la use siempre.
import assert from "node:assert/strict";
import test from "node:test";
import path from "node:path";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const editor = readFileSync(path.join(root, "src/features/sales-assistant/ui/TemplateVariableEditor.tsx"), "utf8")
    .replace(/\r\n/g, "\n");

test("todo cambio del texto pasa por repairTemplateEdit antes de guardarse", () => {
    assert.match(editor, /const repaired = repairTemplateEdit\(previous, next, caret\);/);
    assert.match(editor, /else commitEdit\(value, event\.target\.value, event\.target\.selectionStart\);/);
    // Sin revisar solo se guarda durante una composición del teclado, para no cortarla.
    assert.equal([...editor.matchAll(/onChange\(event\.target\.value\)/g)].length, 1);
    assert.match(editor, /if \(composing\.current\) onChange\(event\.target\.value\);/);
});

test("al terminar una composición del teclado se revisa todo lo que cambió durante ella", () => {
    assert.match(editor, /compositionBase\.current = event\.currentTarget\.value;/);
    assert.match(
        editor,
        /if \(base !== null && base !== element\.value\) commitEdit\(base, element\.value, element\.selectionStart\);/,
    );
});

test("«Borrar» y «Supr» siguen agrandando la selección, para que Ctrl+Z devuelva el dato", () => {
    assert.match(editor, /tokenRangeForDelete\(/);
    assert.match(editor, /if \(range\) element\.setSelectionRange\(range\.start, range\.end\);/);
});
