import assert from 'node:assert/strict';
import createJiti from 'jiti';

const jiti = createJiti(import.meta.url);
const {
    BUSINESS_DATA_CURRENCIES,
    BUSINESS_MODEL_OPTIONS,
    emptyInternalBusinessData,
    validateInternalBusinessData,
    validateMoneyMetric,
} = jiti('../../src/domain/business/internalBusinessData.ts');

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

const validData = () => ({
    averageTicket: { currency: 'USD', mode: 'single', value: 120 },
    ltv: { currency: 'USD', mode: 'range', min: 500, max: 900 },
    cac: { currency: 'USD', mode: 'single', value: 30 },
    businessModels: ['Suscripción'],
    otherBusinessModel: '',
});

test('el contrato compartido conserva monedas y modelos del onboarding', () => {
    assert.deepEqual(BUSINESS_DATA_CURRENCIES, ['USD', 'EUR', 'COP', 'MXN', 'PEN', 'CLP', 'ARS', 'BRL']);
    assert.ok(BUSINESS_MODEL_OPTIONS.includes('SaaS'));
    assert.ok(BUSINESS_MODEL_OPTIONS.includes('Otro'));
});

test('acepta valores únicos y rangos positivos', () => {
    assert.equal(validateMoneyMetric({ currency: 'USD', mode: 'single', value: 1 }), null);
    assert.equal(validateMoneyMetric({ currency: 'EUR', mode: 'range', min: 1, max: 2 }), null);
    assert.deepEqual(validateInternalBusinessData(validData()), {});
});

test('rechaza cero, rangos invertidos y monedas vacías o no admitidas', () => {
    assert.match(validateMoneyMetric({ currency: 'USD', mode: 'single', value: 0 }), /mayor que cero/);
    assert.match(validateMoneyMetric({ currency: 'USD', mode: 'range', min: 10, max: 5 }), /máximo/);
    assert.match(validateMoneyMetric({ currency: '', mode: 'single', value: 10 }), /moneda/);
    assert.match(validateMoneyMetric({ currency: 'BTC', mode: 'single', value: 10 }), /moneda válida/);
});

test('modelo Otro exige descripción; ticket y modelo son obligatorios, LTV y CAC no', () => {
    const errors = validateInternalBusinessData({
        ...validData(),
        businessModels: ['Otro'],
        otherBusinessModel: '   ',
    });
    assert.ok(errors.otherBusinessModel);
    const emptyErrors = validateInternalBusinessData(emptyInternalBusinessData());
    assert.ok(emptyErrors.averageTicket);
    // LTV y CAC son opcionales (2026-12-21): vacíos no son error; con un valor inválido, sí.
    assert.equal(emptyErrors.ltv, undefined);
    assert.equal(emptyErrors.cac, undefined);
    assert.ok(validateInternalBusinessData({ ...validData(), ltv: { currency: 'USD', mode: 'single', value: 0 } }).ltv);
    assert.ok(validateInternalBusinessData({ ...validData(), cac: { currency: 'USD', mode: 'range', min: 5, max: null } }).cac);
    assert.ok(emptyErrors.businessModels);
});

test('rechaza modelos desconocidos o repetidos', () => {
    assert.ok(validateInternalBusinessData({ ...validData(), businessModels: ['Cripto'] }).businessModels);
    assert.ok(validateInternalBusinessData({ ...validData(), businessModels: ['SaaS', 'SaaS'] }).businessModels);
});

test('cada formulario recibe métricas vacías independientes', () => {
    const first = emptyInternalBusinessData();
    const second = emptyInternalBusinessData();
    first.averageTicket.value = 100;
    assert.equal(second.averageTicket.value, null);
});
