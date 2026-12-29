// Los datos de una plantilla del asistente se editan como una sola pieza (pedido del dueño, 2026-12-28):
// «[nombre]» se borra entero con una tecla, el cursor nunca queda dentro de un dato y la vista previa dice qué ve el
// cliente con y sin su nombre. Las frases son las de las plantillas por defecto de onboarding-bre-api.
import assert from 'node:assert/strict';
import test from 'node:test';
import createJiti from 'jiti';

const jiti = createJiti(import.meta.url);
const {
    findTemplateTokens,
    snapSelectionToTokens,
    tokenRangeForDelete,
    repairTemplateEdit,
    buildVariableInsertion,
    insertTemplateVariable,
    templateVariableLabel,
    templateVariableOptions,
    templateUsesCustomerName,
    previewTemplatePlainText,
    previewTemplateText,
    isKnownTemplateVariable,
} = jiti('../../src/domain/bre/templateVariables.ts');

const caret = (position) => ({ start: position, end: position });

test('encuentra los datos entre corchetes y entre llaves, con tilde y sin importar mayúsculas', () => {
    const text = 'Para la sede [agencia], ya tenemos una cita el [día] a las [hora]. {listado_agencias_con_formato} [Nombre]';
    const tokens = findTemplateTokens(text);
    assert.deepEqual(tokens.map((token) => token.key), ['agencia', 'día', 'hora', 'listado_agencias_con_formato', 'nombre']);
    assert.deepEqual(tokens.map((token) => token.style), ['bracket', 'bracket', 'bracket', 'brace', 'bracket']);
    for (const token of tokens) assert.equal(text.slice(token.start, token.end), token.raw);
});

test('una expresión {{ }} de n8n no es un dato, ni lo que no empieza por letra', () => {
    assert.deepEqual(findTemplateTokens('Hola {{nombre}} y {{ $json.x }}'), []);
    assert.deepEqual(findTemplateTokens('Opción [1], [ ] y [con espacio]'), []);
});

test('«Borrar» justo después de [nombre] lo toma entero; «Supr» justo antes, también', () => {
    const text = 'Perfecto [nombre], ya tengo sus datos.';
    const start = text.indexOf('[nombre]');
    const end = start + '[nombre]'.length;
    assert.deepEqual(tokenRangeForDelete(text, caret(end), 'Backspace'), { start, end });
    assert.deepEqual(tokenRangeForDelete(text, caret(start), 'Delete'), { start, end });
    // Lejos de un dato, el navegador borra como siempre.
    assert.equal(tokenRangeForDelete(text, caret(3), 'Backspace'), null);
    assert.equal(tokenRangeForDelete(text, caret(end), 'Delete'), null, 'después del dato, Supr borra la coma');
    assert.equal(tokenRangeForDelete(text, caret(start), 'Backspace'), null, 'antes del dato, Borrar borra el espacio');
});

test('una selección que corta un dato se agranda para borrarlo entero', () => {
    const text = 'Gracias, [nombre]. Hoy es [fecha_base_oficial].';
    const start = text.indexOf('[nombre]');
    assert.deepEqual(tokenRangeForDelete(text, { start: start + 3, end: start + 5 }, 'Backspace'), { start, end: start + 8 });
    const from = text.indexOf('Hoy');
    const fecha = text.indexOf('[fecha');
    assert.deepEqual(
        tokenRangeForDelete(text, { start: from, end: fecha + 4 }, 'Delete'),
        { start: from, end: fecha + '[fecha_base_oficial]'.length },
    );
    assert.equal(tokenRangeForDelete(text, { start: 0, end: 7 }, 'Delete'), null, 'una selección limpia no se toca');
});

test('un clic dentro de un dato deja el cursor en su borde más cercano', () => {
    const text = '¡Hola [nombre]!';
    const start = text.indexOf('[nombre]');
    const end = start + '[nombre]'.length;
    assert.deepEqual(snapSelectionToTokens(text, caret(start + 2)), caret(start));
    assert.deepEqual(snapSelectionToTokens(text, caret(end - 2)), caret(end));
    assert.deepEqual(snapSelectionToTokens(text, caret(start)), caret(start), 'en el borde no se mueve');
});

test('las flechas atraviesan el dato hacia donde iban, sin quedar atrapadas', () => {
    const text = '¡Hola [nombre]!';
    const start = text.indexOf('[nombre]');
    const end = start + '[nombre]'.length;
    // → desde el borde izquierdo: salta al derecho.
    assert.deepEqual(snapSelectionToTokens(text, caret(start + 1), caret(start)), caret(end));
    // ← desde el borde derecho: salta al izquierdo.
    assert.deepEqual(snapSelectionToTokens(text, caret(end - 1), caret(end)), caret(start));
});

test('Mayús + flecha selecciona el dato entero y también se puede achicar', () => {
    const text = 'Hola [nombre] gracias';
    const start = text.indexOf('[nombre]');
    const end = start + '[nombre]'.length;
    // Agranda hacia la derecha: el final entra al dato y se va a su borde derecho.
    assert.deepEqual(snapSelectionToTokens(text, { start: 0, end: start + 1 }, { start: 0, end: start }), { start: 0, end });
    // Achica hacia la izquierda desde el borde derecho: el final se va al borde izquierdo.
    assert.deepEqual(snapSelectionToTokens(text, { start: 0, end: end - 1 }, { start: 0, end }), { start: 0, end: start });
    // Arrastrar con el mouse desde dentro del dato: lo toma entero.
    assert.deepEqual(snapSelectionToTokens(text, { start: start + 2, end: text.length }), { start, end: text.length });
});

test('el botón pone el dato con los espacios justos', () => {
    assert.equal(buildVariableInsertion('Hola!', caret(4), '[nombre]'), ' [nombre]');
    assert.equal(buildVariableInsertion('¡', caret(1), '[nombre]'), '[nombre]');
    assert.equal(buildVariableInsertion('Hola gracias', caret(5), '[nombre]'), '[nombre] ');
    assert.equal(buildVariableInsertion('Gracias,', caret(8), '[nombre]'), ' [nombre]');
    assert.equal(buildVariableInsertion('', caret(0), '[nombre]'), '[nombre]');
    const inserted = insertTemplateVariable('¡Hola!', caret(5), '[nombre]');
    assert.deepEqual(inserted, { text: '¡Hola [nombre]!', caret: '¡Hola [nombre]'.length });
});

test('poner un dato con el cursor dentro de otro nunca lo parte', () => {
    const text = 'Hola [nombre]';
    const inserted = insertTemplateVariable(text, caret(text.indexOf('[nombre]') + 3), '[nombre]');
    assert.equal(findTemplateTokens(inserted.text).length, 2);
    assert.match(inserted.text, /^Hola \[nombre\] ?\[nombre\]$/);
});

test('sin nombre, la frase queda bien puntuada como la deja el asistente', () => {
    const cases = [
        ['¡Hola [nombre]! Gracias por escribir.', '¡Hola! Gracias por escribir.'],
        ['Perfecto [nombre], ya tengo sus datos iniciales.', 'Perfecto, ya tengo sus datos iniciales.'],
        ['Apreciamos mucho su tiempo [nombre]. Será un placer atenderle.', 'Apreciamos mucho su tiempo. Será un placer atenderle.'],
        ['Perfecto, [nombre]. Por lo que me comenta', 'Perfecto. Por lo que me comenta'],
        ['¡Gracias, [nombre]!\n\nPara la sede', '¡Gracias!\n\nPara la sede'],
        ['Gracias por compartir su ubicación [nombre].', 'Gracias por compartir su ubicación.'],
        ['[nombre], gracias por escribirnos.', 'Gracias por escribirnos.'],
    ];
    for (const [template, expected] of cases) assert.equal(previewTemplatePlainText(template), expected, template);
});

test('con nombre, el nombre va donde estaba el dato', () => {
    assert.equal(previewTemplatePlainText('¡Hola [nombre]! Gracias.', { name: 'Ana' }), '¡Hola Ana! Gracias.');
    assert.equal(previewTemplatePlainText('Perfecto, [NOMBRE].', { name: 'Ana' }), 'Perfecto, Ana.');
});

test('los demás datos se muestran con su nombre en español', () => {
    const segments = previewTemplateText('Le esperamos el [fecha] a las [hora] en [agencia].', { name: 'Ana' });
    assert.deepEqual(
        segments.filter((segment) => segment.kind === 'variable').map((segment) => segment.label),
        ['Fecha', 'Hora', 'Sede elegida'],
    );
    assert.equal(previewTemplatePlainText('Hoy es [fecha_base_oficial].'), 'Hoy es «Fecha de hoy».');
});

test('los botones: «Nombre del cliente» siempre y después los datos conocidos que ya usa la plantilla', () => {
    const saved = 'Le esperamos el [fecha] a las [hora] en {listado_agencias_con_formato}. [Importante] [nombre]';
    const draft = 'Le esperamos el [fecha].';
    const options = templateVariableOptions(saved, draft);
    assert.deepEqual(options.map((option) => option.raw), ['[nombre]', '[fecha]', '[hora]', '{listado_agencias_con_formato}']);
    assert.deepEqual(options.map((option) => option.label), ['Nombre del cliente', 'Fecha', 'Hora', 'Lista de sedes']);
    assert.deepEqual(templateVariableOptions('Sin datos').map((option) => option.key), ['nombre']);
});

test('nombres legibles y quién usa el nombre', () => {
    assert.equal(templateVariableLabel('nombre'), 'Nombre del cliente');
    assert.equal(templateVariableLabel('DÍA'), 'Día');
    assert.equal(templateVariableLabel('zona_extra'), 'Zona extra');
    assert.equal(isKnownTemplateVariable('zona_extra'), false);
    assert.equal(templateUsesCustomerName('Hola [Nombre]'), true);
    assert.equal(templateUsesCustomerName('Hola [nombre_apellido]'), false);
});

// Codex, PR #174: Gboard (Android) borra sin mandar «Borrar» (la tecla llega como «Unidentified», o el borrado va dentro
// de una composición). La revisión del cambio, y no la tecla, es la que garantiza que un dato nunca quede partido.
test('el teclado del celular no puede dejar un dato partido: se va entero y lo escrito dentro pasa a su borde', () => {
    // Borrar justo después del dato: el navegador ya quitó la «]».
    assert.deepEqual(repairTemplateEdit('Hola [nombre]', 'Hola [nombre', 12), { text: 'Hola ', caret: 5 });
    assert.deepEqual(repairTemplateEdit('Hola [nombre]', 'Hola [nombre'), { text: 'Hola ', caret: 5 }, 'sin cursor conocido también');
    // Una letra del medio, como la borra una composición.
    assert.deepEqual(
        repairTemplateEdit('Hola [nombre], ¿cómo está?', 'Hola [nombe], ¿cómo está?', 10),
        { text: 'Hola , ¿cómo está?', caret: 5 },
    );
    // Un borrado que toma texto y parte de un dato; el dato siguiente queda intacto.
    assert.deepEqual(repairTemplateEdit('Hola [nombre] y [fecha]', 'Hola [nom[fecha]', 9), { text: 'Hola [fecha]', caret: 5 });
    // Pegar encima de una parte: el dato se va y lo pegado se queda.
    assert.deepEqual(repairTemplateEdit('Hola [nombre]', 'Hola [nomXYZ', 12), { text: 'Hola XYZ', caret: 8 });
    // Escribir dentro de un dato: va al borde más cercano.
    assert.deepEqual(repairTemplateEdit('[nombre]', '[nom bre]', 5), { text: '[nombre] ', caret: 9 });
    assert.deepEqual(repairTemplateEdit('Hola [nombre]', 'Hola [nxombre]', 8), { text: 'Hola x[nombre]', caret: 6 });
});

test('un cambio que no toca el interior de un dato se guarda tal cual', () => {
    assert.equal(repairTemplateEdit('Hola [nombre]', 'Hola [nombre]!', 14), null, 'escribir después del dato');
    assert.equal(repairTemplateEdit('Hola [nombre]', 'Hola ', 5), null, 'el dato entero, como lo borra «Borrar»');
    assert.equal(repairTemplateEdit('Hola', 'Hol', 3), null, 'sin datos');
    assert.equal(repairTemplateEdit('Hola [nombre]', 'Hola [nombre]', 13), null, 'sin cambio');
    // Un «[» suelto antes del dato: con el cursor se sabe que se borró ese y no el del dato.
    assert.equal(repairTemplateEdit('[[nombre]', '[nombre]', 0), null);
});

// Codex, PR #174 (segunda nota): con un dato entero en lugar de otro, el diff más corto deja fuera los «[» y «]» que
// comparten, y la regla creía que el dato se había partido: «Hola [nombre]» → «Hola [fecha]» quedaba «Hola fecha», y un
// botón justo antes de un dato dejaba «Hola fecha][[nombre]».
test('un dato entero en lugar de otro, o junto a otro, se guarda tal cual', () => {
    assert.equal(repairTemplateEdit('Hola [nombre]', 'Hola [fecha]', 12), null, 'pegar un dato sobre otro');
    assert.equal(repairTemplateEdit('Hola [nombre]', 'Hola [fecha]'), null, 'sin cursor conocido también');
    const over = insertTemplateVariable('Hola [nombre]', { start: 5, end: 13 }, '[fecha]');
    assert.equal(over.text, 'Hola [fecha]');
    assert.equal(repairTemplateEdit('Hola [nombre]', over.text, over.caret), null, 'botón con el dato seleccionado');
    const beside = insertTemplateVariable('Hola [nombre]', caret(5), '[fecha]');
    assert.equal(beside.text, 'Hola [fecha][nombre]');
    assert.equal(repairTemplateEdit('Hola [nombre]', beside.text, beside.caret), null, 'botón justo antes de un dato');
    assert.equal(repairTemplateEdit('[ab][b]', '[b]', 0), null, 'borrar el primero de dos datos seguidos');
    assert.equal(repairTemplateEdit('[ab][b]', '[b]'), null, 'sin cursor conocido también');
});

const strayBrackets = (text) => {
    const tokens = findTemplateTokens(text);
    return [...text].filter((char, index) => '[]{}'.includes(char) && !tokens.some((token) => token.start <= index && index < token.end)).length;
};
const applyEdit = (previous, next, position) => repairTemplateEdit(previous, next, position)?.text ?? next;
const SAMPLES = [
    'Hola [nombre], tu cita es el [día] a las [hora].',
    '{listado_agencias_con_formato}\n¿Cuál prefiere, [nombre]?',
    '[a][b]',
    '[ab][b]',
    'x[nombre]y',
];

test('en cualquier posición: los botones y pegar un dato nunca se tocan, y borrar o escribir nunca deja un dato partido', () => {
    for (const sample of SAMPLES) {
        const tokens = findTemplateTokens(sample);
        assert.equal(strayBrackets(sample), 0, sample);
        for (let position = 0; position <= sample.length; position += 1) {
            for (const raw of ['[fecha]', '{zona_deducida}']) {
                const inserted = insertTemplateVariable(sample, caret(position), raw);
                assert.equal(repairTemplateEdit(sample, inserted.text, inserted.caret), null, `${sample} · botón ${raw} en ${position}`);
            }
            const typed = sample.slice(0, position) + 'z' + sample.slice(position);
            const afterTyping = applyEdit(sample, typed, position + 1);
            assert.equal(strayBrackets(afterTyping), 0, `${sample} · escribir en ${position}`);
            assert.equal(findTemplateTokens(afterTyping).length, tokens.length, `${sample} · escribir en ${position}`);
        }
        for (const token of tokens) {
            const selected = insertTemplateVariable(sample, { start: token.start, end: token.end }, '[fecha]');
            assert.equal(repairTemplateEdit(sample, selected.text, selected.caret), null, `${sample} · botón sobre ${token.raw}`);
            const pasted = sample.slice(0, token.start) + '[fecha]' + sample.slice(token.end);
            assert.equal(repairTemplateEdit(sample, pasted, token.start + 7), null, `${sample} · pegar sobre ${token.raw}`);
            assert.equal(repairTemplateEdit(sample, pasted), null, `${sample} · pegar sobre ${token.raw}, sin cursor`);
        }
        for (let position = 0; position < sample.length; position += 1) {
            const deleted = sample.slice(0, position) + sample.slice(position + 1);
            for (const [label, result] of [
                ['con el cursor', applyEdit(sample, deleted, position)],
                ['sin cursor', applyEdit(sample, deleted)],
            ]) {
                assert.equal(strayBrackets(result), 0, `${sample} · borrar ${position} ${label}: ${result}`);
                assert.ok(findTemplateTokens(result).length >= tokens.length - 1, `${sample} · borrar ${position} ${label}: ${result}`);
            }
        }
    }
});
