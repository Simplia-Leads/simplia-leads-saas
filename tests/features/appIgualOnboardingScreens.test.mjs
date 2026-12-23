/** Bloque 6: las dos pantallas usan el mismo componente y la app sigue el orden y los nombres del onboarding. */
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

const config = read('src/features/sales-assistant/ui/BotAssistantConfigSection.tsx');
const page = read('src/features/sales-assistant/ui/SalesAssistantPage.tsx');

test('Configuración del asistente: el orden y los nombres son los del onboarding, y después lo que ya existía', () => {
    const block = config.slice(config.indexOf('const CONFIG_MODULES'), config.indexOf('] as const;'));
    const labels = [...block.matchAll(/label: '([^']+)'/g)].map((m) => m[1]);
    assert.deepEqual(labels, [
        'Datos del negocio', 'Tus números de venta', 'Productos', 'Objetivo operativo', 'Reglas de tiempo',
        'Tono y emojis', 'Qué preguntar antes', 'Restricciones', 'FAQs', 'Plantillas', 'Filtros', 'Datos del lead',
    ]);
    assert.doesNotMatch(config, /Comportamiento/);
});

// Decisión del dueño (2026-12-22): «Filtros» lo ve solo Simplia en «Entrar como administrador». Se oculta la pestaña
// y su contenido; los datos y el bloque del prompt no se tocan.
test('«Filtros» solo aparece en «Entrar como administrador»', () => {
    assert.match(config, /const SIMPLIA_ONLY_MODULES: readonly string\[\] = \['filters'\]/);
    assert.match(config, /const \{ isAdminViewingAs \} = useAuth\(\)/);
    assert.match(config, /\{modules\.map\(\(module\) =>/);
    assert.match(config, /\{isAdminViewingAs \? \(\s*<TabsContent value="filters">/);
    assert.doesNotMatch(config, /MODULES\.map/, 'la barra de pestañas usa la lista ya filtrada');
});

test('el objetivo se cambia en Configuración del asistente; «Cuenta» conserva la clave y el costo, y ?tab=cuenta sigue abriendo', () => {
    assert.match(config, /<ObjectiveSwitchCard projectId=/);
    assert.match(page, /SALES_ASSISTANT_TABS = \['disponibilidad', 'cuenta', 'asistente'\]/);
    assert.match(page, /<OpenAiBotKeyCard/);
    assert.match(page, /<BotCostEstimateCard/);
    // Sin hueco: fuera de la prueba hay un enlace al módulo nuevo y en la prueba el objetivo se queda donde estaba.
    assert.match(page, /setRequestedModule\('objective'\)/);
    assert.match(page, /isTrial \? \(\s*\/\/[^]*<ObjectiveSwitchCard/);
});

const shared = [
    ['Tus números de venta', 'src/shared/ui/onboarding/SalesNumbersEditor', 'src/features/onboarding-bre/ui/steps/InternalStep.tsx', 'src/features/sales-assistant/ui/BusinessDataForm.tsx'],
    ['Tono y emojis', 'src/shared/ui/onboarding/ToneAndEmojiPicker', 'src/features/onboarding-bre/ui/steps/StyleStep.tsx', 'src/features/sales-assistant/ui/BotTextForms.tsx'],
    ['Restricciones', 'src/shared/ui/onboarding/RestrictionsEditor', 'src/features/onboarding-bre/ui/steps/GapsStep.tsx', 'src/features/sales-assistant/ui/BotTextForms.tsx'],
    ['Productos', 'src/shared/ui/catalog/CatalogWorkspace', 'src/features/onboarding-bre/ui/steps/CatalogStep.tsx', 'src/features/sales-assistant/ui/BotCatalogForms.tsx'],
    ['Reglas de tiempo', 'src/shared/ui/onboarding/AgendaRulesEditor', 'src/features/onboarding-bre/ui/steps/AgendaStep.tsx', 'src/features/sales-assistant/ui/BotStructuredForms.tsx'],
    ['Datos del negocio', 'src/shared/ui/onboarding/ContextFieldCard', 'src/features/onboarding-bre/ui/steps/GapsStep.tsx', 'src/features/sales-assistant/ui/BusinessContextForm.tsx'],
    ['Objetivo', 'src/shared/ui/onboarding/ObjectiveOptions', 'src/features/onboarding-bre/ui/steps/ObjectiveStep.tsx', 'src/features/sales-assistant/ui/ObjectiveSwitchCard.tsx'],
];
for (const [name, component, onboarding, app] of shared) {
    test(`${name}: el onboarding y la app importan el mismo componente`, () => {
        const importPath = component.replace('src/', '@/');
        assert.match(read(onboarding), new RegExp(`from ["']${importPath}["']`), `${onboarding} no usa ${importPath}`);
        assert.match(read(app), new RegExp(`from ["']${importPath}["']`), `${app} no usa ${importPath}`);
    });
}

test('las plantillas se agrupan con la sección «FAQs» y el servidor manda la pregunta de cada FAQ', () => {
    const forms = read('src/features/sales-assistant/ui/BotTextForms.tsx');
    assert.match(forms, /<SelectLabel>FAQs<\/SelectLabel>/);
    assert.match(forms, /describeFaqTemplateUsage\(template\.question\)/);
    const api = read('supabase/functions/onboarding-bre-api/index.ts');
    assert.match(api, /entry\.group === "faq" \? \{ question: String\(entry\.question/);
});

test('LTV y CAC ya no entran al prompt, y vacíos no bloquean ni en el servidor', () => {
    const api = read('supabase/functions/onboarding-bre-api/index.ts');
    const fn = api.slice(api.indexOf('const formatInternalDataForPrompt'), api.indexOf('const renderTemplateScenario'));
    assert.doesNotMatch(fn, /LTV|CAC|internalData\?\.ltv|internalData\?\.cac/);
    assert.match(fn, /Ticket promedio/);
    assert.match(api, /if \(!moneyMetricIsEmpty\(data\?\.ltv\)\) validateMoney/);
    assert.match(api, /if \(!moneyMetricIsEmpty\(data\?\.cac\)\) validateMoney/);
});

test('«Datos del negocio» se guarda con su propio módulo y sin reabrir el onboarding', () => {
    const api = read('supabase/functions/onboarding-bre-api/index.ts');
    const block = api.slice(api.indexOf('if (moduleKey === "business_context")'), api.indexOf('if (moduleKey === "filters")'));
    assert.match(block, /context_fields/);
    assert.doesNotMatch(block, /invalidateBaseCompletion|status: "collecting_answers"/);
    assert.match(api, /BUSINESS_CONTEXT_OWN_MODULE_KEYS = new Set\(\["communication_tone", "faqs", "general_restrictions"\]\)/);
});

test('el costo por mensaje se escribe en centavos en la tarjeta', () => {
    const card = read('src/shared/ui/integrations/BotCostEstimateCard.tsx');
    assert.match(card, /formatCostPerMessage\(perMessage, activeCurrency\)/);
});
