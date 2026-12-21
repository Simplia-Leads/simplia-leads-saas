/**
 * Bloque 6, «La app igual que el onboarding» (2026-12-21): reglas puras (restricciones, cuándo se usa la plantilla de
 * una FAQ, orden de plantillas, costo en centavos) y que las dos pantallas usen el mismo componente.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import createJiti from 'jiti';

const jiti = createJiti(import.meta.url);
const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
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

const restrictions = jiti('../../src/domain/bre/restrictions.ts');
const usage = jiti('../../src/domain/bre/faqTemplateUsage.ts');
const order = jiti('../../src/domain/bre/templateOrder.ts');
const cost = jiti('../../src/domain/bre/costDisplay.ts');

// --- Restricciones -------------------------------------------------------------------------------------------------
test('restricciones: ida y vuelta con el texto guardado (una regla por línea)', () => {
    const stored = 'No dar precios que no estén en el catálogo.\nNo hablar de la competencia.';
    assert.deepEqual(restrictions.parseRestrictions(stored), ['No dar precios que no estén en el catálogo.', 'No hablar de la competencia.']);
    assert.equal(restrictions.serializeRestrictions(restrictions.parseRestrictions(stored)), stored);
});

test('restricciones: un texto viejo con viñetas, vacías y CRLF no pierde ninguna regla', () => {
    const legacy = '• No prometer descuentos.\r\n\r\n- No dar diagnósticos.\r\n1. No hablar de política.';
    assert.deepEqual(restrictions.parseRestrictions(legacy), ['No prometer descuentos.', 'No dar diagnósticos.', 'No hablar de política.']);
    assert.deepEqual(restrictions.parseRestrictions(null), []);
});

test('restricciones: serializar descarta vacías y no deja saltos dentro de una regla', () => {
    assert.equal(restrictions.serializeRestrictions(['  ', 'No fiar', 'Solo\ncontado', '']), 'No fiar\nSolo contado');
    assert.equal(restrictions.restrictionsAreValid([]), false);
    assert.equal(restrictions.restrictionsAreValid(['No']), false);
    assert.equal(restrictions.restrictionsAreValid(['No fiar']), true);
});

test('restricciones: la vista previa usa la plantilla real y avisa que es un ejemplo', () => {
    const preview = restrictions.buildRestrictionPreview('No hablar de la competencia.');
    assert.ok(preview);
    assert.match(preview.assistantMessage, /Lamentamos no poder ayudarle por el momento/);
    assert.doesNotMatch(preview.assistantMessage, /\[nombre\]/);
    assert.match(preview.note, /Ejemplo/);
    assert.equal(restrictions.buildRestrictionPreview('   '), null);
    // La plantilla editada por el negocio gana.
    assert.equal(restrictions.buildRestrictionPreview('No fiar', 'Hola [nombre]\nSolo de contado.').assistantMessage, 'Hola\nSolo de contado.');
});

test('restricciones: la plantilla de respaldo es la que compila el servidor', () => {
    const api = read('supabase/functions/onboarding-bre-api/index.ts');
    const match = api.match(/name: "PLANTILLA_NO_AYUDA",\s*content: `([^`]+)`/);
    assert.ok(match, 'PLANTILLA_NO_AYUDA no está en el compilador');
    const compiled = match[1].replace(/\\+n/g, '\n').replace(/\n+$/, '').split('\n').map((line) => line.trim()).filter(Boolean);
    assert.deepEqual(restrictions.RESTRICTION_FALLBACK_TEMPLATE.split('\n'), compiled);
});

// --- FAQ: cuándo la usa el asistente -----------------------------------------------------------------------------
test('faq: «Cuándo la usa» sale de la pregunta guardada, con y sin signos', () => {
    assert.equal(usage.describeFaqTemplateUsage('¿Qué tipo de seguros ofrece Prodeseg?'), 'Cuando el cliente pregunta sobre qué tipo de seguros ofrece Prodeseg.');
    assert.equal(usage.describeFaqTemplateUsage('Qué tipo de seguros ofrece Prodeseg'), 'Cuando el cliente pregunta sobre qué tipo de seguros ofrece Prodeseg.');
    assert.equal(usage.describeFaqTemplateUsage('¿¿Cuánto cuesta la consulta??'), 'Cuando el cliente pregunta sobre cuánto cuesta la consulta.');
    assert.equal(usage.describeFaqTemplateUsage('  ¡Hacen envíos!  '), 'Cuando el cliente pregunta sobre hacen envíos.');
});

test('faq: mayúsculas sostenidas, vacía y larga', () => {
    assert.equal(usage.describeFaqTemplateUsage('¿QUÉ SEGUROS OFRECEN?'), 'Cuando el cliente pregunta sobre qué seguros ofrecen.');
    assert.equal(usage.describeFaqTemplateUsage(''), 'Cuando el cliente hace esta pregunta frecuente.');
    assert.equal(usage.describeFaqTemplateUsage(undefined), 'Cuando el cliente hace esta pregunta frecuente.');
    const long = usage.describeFaqTemplateUsage(`¿${'Cuánto tarda el proceso completo de afiliación '.repeat(6)}?`);
    assert.ok(long.endsWith('…'), long);
    assert.ok(long.length < 160, String(long.length));
    for (const text of [long, usage.describeFaqTemplateUsage('¿Qué horario tienen?')]) {
        assert.doesNotMatch(text, /[¿?¡]/);
        assert.doesNotMatch(text, /sobre [A-ZÁÉÍÓÚ]/);
    }
});

// --- Orden de plantillas --------------------------------------------------------------------------------------------
test('plantillas: primero las nueve que más cambian, después el resto y al final las FAQs', () => {
    const t = (name, group = 'universal') => ({ name, group });
    const input = [
        t('PLANTILLA_CONFIRMACION', 'objective'), t('PLANTILLA_FAQ_A', 'faq'), t('PLANTILLA_AGRADECIMIENTO_LIMITADO'),
        t('PLANTILLA_LOPDP'), t('PLANTILLA_FAQ_B', 'faq'), t('PLANTILLA_BIENVENIDA'), t('PLANTILLA_NO_INTERES'),
        t('PLANTILLA_NO_APLICA'), t('PLANTILLA_CLIENTE_TIENE_DUDAS'), t('PLANTILLA_LENGUAJE_OFENSIVO_CIERRE'),
        t('PLANTILLA_EQUIVOCACION_CHAT'), t('PLANTILLA_AGRADECIMIENTO_UTIL'), t('PLANTILLA_MIS_CITAS', 'objective'),
    ];
    const sections = order.sectionTemplates(input);
    assert.deepEqual(sections.priority.map((x) => x.name), [
        'PLANTILLA_LOPDP', 'PLANTILLA_BIENVENIDA', 'PLANTILLA_NO_APLICA', 'PLANTILLA_NO_INTERES', 'PLANTILLA_CLIENTE_TIENE_DUDAS',
        'PLANTILLA_LENGUAJE_OFENSIVO_CIERRE', 'PLANTILLA_EQUIVOCACION_CHAT', 'PLANTILLA_AGRADECIMIENTO_UTIL', 'PLANTILLA_AGRADECIMIENTO_LIMITADO',
    ]);
    assert.deepEqual(sections.others.map((x) => x.name), ['PLANTILLA_CONFIRMACION', 'PLANTILLA_MIS_CITAS']);
    assert.deepEqual(sections.faqs.map((x) => x.name), ['PLANTILLA_FAQ_A', 'PLANTILLA_FAQ_B']);
    // Si una no existe (p. ej. sin LOPDP) no se inventa y nada se pierde.
    const sin = order.sectionTemplates([t('PLANTILLA_BIENVENIDA'), t('PLANTILLA_X')]);
    assert.equal(sin.priority.length + sin.others.length + sin.faqs.length, 2);
});

// --- Costo ----------------------------------------------------------------------------------------------------------
test('costo: en centavos con coma decimal; desde una unidad, en la moneda', () => {
    assert.equal(cost.formatCostPerMessage(0.0024), '0,24 centavos');
    assert.equal(cost.formatCostPerMessage(0.01), '1 centavo');
    assert.equal(cost.formatCostPerMessage(0.0000004), 'menos de 0,01 centavos');
    assert.equal(cost.formatCostPerMessage(0), '0 centavos');
    assert.equal(cost.formatCostPerMessage(0.125), '12,5 centavos');
    assert.match(cost.formatCostPerMessage(1.5), /1,50/);
    assert.doesNotMatch(cost.formatCostPerMessage(0.0024), /\$/);
});

await import('./appIgualOnboardingScreens.test.mjs');
