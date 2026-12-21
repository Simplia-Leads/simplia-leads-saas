import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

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

test('«Tus números de venta» (antes «Datos del negocio») usa el módulo internal_data y va después de los datos del negocio', () => {
    const config = read('src/features/sales-assistant/ui/BotAssistantConfigSection.tsx');
    const form = read('src/features/sales-assistant/ui/BusinessDataForm.tsx');
    assert.match(config, /: 'business_context'\);/, 'arranca en «Datos del negocio»');
    assert.ok(config.indexOf("key: 'business_context'") < config.indexOf("key: 'internal_data'"));
    assert.match(config, /label: 'Tus números de venta'/);
    assert.match(form, /onSave\('internal_data', \{ data \}\)/);
    assert.match(form, /Información privada/);
});

test('el backend lee y actualiza la misma section_answer sin retroceder onboarding', () => {
    const api = read('supabase/functions/onboarding-bre-api/index.ts');
    const updateStart = api.indexOf('if (action === "update_bot_settings_module")');
    const updateEnd = api.indexOf('if (action === "publish_prompt_version")', updateStart);
    const updateSection = api.slice(updateStart, updateEnd);
    assert.match(updateSection, /moduleKey === "internal_data"/);
    assert.match(updateSection, /section_key: "internal_data"/);
    assert.match(updateSection, /field_key: "payload"/);
    assert.match(updateSection, /summary\.updatedFields/);
    assert.doesNotMatch(updateSection, /invalidateBaseCompletion|current_step|completion_payload|summary\.cac|summary\.ltv|summary\.averageTicket/);
    assert.match(api, /internalData: data\.internalData/);
});

test('la frontera HTTP decodifica para editar y canonicaliza antes de persistir', () => {
    const api = read('supabase/functions/onboarding-bre-api/index.ts');
    const form = read('src/features/sales-assistant/ui/BotTextForms.tsx');
    const page = read('src/features/sales-assistant/ui/SalesAssistantPage.tsx');
    assert.match(api, /content: templateRuntimeToEditorText\(entry\.content\)/);
    assert.match(api, /content: templateEditorToRuntimeText\(editorContent\)/);
    assert.match(form, /templateRuntimeToEditorText\(current\.content\)/);
    assert.match(page, /promptBlockContentForDisplay\(block\.blockKey, block\.before\)/);
    assert.match(page, /promptBlockContentForDisplay\(block\.blockKey, block\.after\)/);
});
await import('./appIgualOnboarding.test.mjs');
