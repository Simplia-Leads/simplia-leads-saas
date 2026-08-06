import assert from 'node:assert/strict';
import createJiti from 'jiti';

const jiti = createJiti(import.meta.url);
const {
    normalizeTemplateLineEndings,
    promptBlockContentForDisplay,
    templateEditorToRuntimeText,
    templateRuntimeToEditorText,
} = jiti('../../src/features/sales-assistant/domain/botSettings.ts');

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

test('normaliza CRLF y CR sin tocar líneas vacías', () => {
    assert.equal(normalizeTemplateLineEndings('uno\r\n\r\ndos\rtres'), 'uno\n\ndos\ntres');
});

test('oculta el formato runtime actual sin duplicar saltos', () => {
    assert.equal(templateRuntimeToEditorText('Hola\\n\nMundo\\n'), 'Hola\nMundo\n');
});

test('convierte tokens legacy pegados por el usuario en saltos reales', () => {
    assert.equal(templateRuntimeToEditorText('Hola\\nMundo'), 'Hola\nMundo');
});

test('codifica cada Enter y conserva líneas vacías y salto final', () => {
    const editor = 'Hola [nombre]\n\nHasta luego\n';
    assert.equal(templateEditorToRuntimeText(editor), 'Hola [nombre]\\n\n\\n\nHasta luego\\n\n');
    assert.equal(templateRuntimeToEditorText(templateEditorToRuntimeText(editor)), editor);
});

test('canonicalizar dos veces no duplica marcadores técnicos', () => {
    const canonical = 'Línea uno\\n\nLínea dos\\n\n';
    assert.equal(templateEditorToRuntimeText(canonical), canonical);
});

test('el historial solo normaliza el bloque de plantillas', () => {
    assert.equal(promptBlockContentForDisplay('templates_block', 'Hola\\n\nMundo'), 'Hola\nMundo');
    assert.equal(promptBlockContentForDisplay('variables_block', 'valor\\n'), 'valor\\n');
    assert.equal(promptBlockContentForDisplay('templates_block', null), null);
});
