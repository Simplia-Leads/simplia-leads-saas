// Ajustes → Actividad por temas (2026-12-28): cada acción registrada va en un solo tema, y una acción nueva sin tema
// hace fallar esta prueba (solo aparecería en «Todo»). Doc: docs/admin/AUDITORIA_ACCIONES_NEGOCIO.md.
import assert from 'node:assert/strict';
import test from 'node:test';
import createJiti from 'jiti';

const jiti = createJiti(import.meta.url);
const { knownOrganizationActionCodes } = jiti('../../src/domain/audit/organizationActionLabels.ts');
const {
    ORGANIZATION_ACTION_CATEGORIES,
    ORGANIZATION_ACTION_CATEGORY_CODES,
    LIMITED_ACTIVITY_CATEGORIES,
    actionCategoryOf,
    actionCodesForCategory,
    isOrganizationActionCategory,
} = jiti('../../src/domain/audit/organizationActionCategories.ts');

test('cada acción conocida tiene exactamente un tema', () => {
    const missing = [];
    const repeated = [];
    for (const code of knownOrganizationActionCodes()) {
        const homes = ORGANIZATION_ACTION_CATEGORIES.filter((category) => ORGANIZATION_ACTION_CATEGORY_CODES[category.id].includes(code));
        if (homes.length === 0) missing.push(code);
        if (homes.length > 1) repeated.push(`${code}: ${homes.map((home) => home.id).join(', ')}`);
    }
    assert.deepEqual(missing, [], 'dale un tema en src/domain/audit/organizationActionCategories.ts');
    assert.deepEqual(repeated, []);
});

test('un tema solo nombra acciones que existen (un error de tipeo filtraría la consulta en vacío)', () => {
    const known = new Set(knownOrganizationActionCodes());
    const unknown = Object.values(ORGANIZATION_ACTION_CATEGORY_CODES).flat().filter((code) => !known.has(code));
    assert.deepEqual(unknown, []);
});

test('los temas en orden, con nombre y descripción, y los que ve quien no administra', () => {
    assert.deepEqual(ORGANIZATION_ACTION_CATEGORIES.map((category) => category.label), [
        'Leads', 'Equipo', 'Asistente de Ventas', 'Canales e integraciones', 'Campañas', 'Facturación',
    ]);
    for (const category of ORGANIZATION_ACTION_CATEGORIES) assert.ok(category.description.length > 10, category.id);
    assert.deepEqual([...LIMITED_ACTIVITY_CATEGORIES], ['leads', 'equipo']);
});

test('buscar el tema de una acción y las acciones de un tema', () => {
    assert.equal(actionCategoryOf('reply_to_lead'), 'leads');
    assert.equal(actionCategoryOf('publish_prompt_version'), 'asistente');
    assert.equal(actionCategoryOf('confirm_recurring_payphone_payment'), 'facturacion');
    assert.equal(actionCategoryOf('accion_que_no_existe'), null);
    assert.ok(actionCodesForCategory('campanas').includes('launch_campaign'));
    assert.equal(isOrganizationActionCategory('equipo'), true);
    assert.equal(isOrganizationActionCategory('todo'), false);
});
