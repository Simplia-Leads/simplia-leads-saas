// «Cómo conversa el asistente» en el onboarding (Plan 7, paso 5, 2026-11-19).
// El subpaso guarda «Pedir los datos en varios mensajes» y «Ofrecer contacto con un asesor sin agendar» con
// save_conversation_options. Riesgos que esta prueba cierra: que el guardado del árbol pise esas columnas, que
// el onboarding y Ajustes validen distinto, que guardar mueva el paso del onboarding y que el subpaso no sea el
// último en los dos caminos (con y sin preguntas filtro).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const api = read("supabase/functions/onboarding-bre-api/index.ts");
const block = (source, start, end) => {
    const from = source.indexOf(start);
    assert(from >= 0, `no está: ${start}`);
    const to = source.indexOf(end, from + start.length);
    assert(to > from, `sin fin: ${end}`);
    return source.slice(from, to);
};

test("save_conversation_options solo escribe las dos opciones y no mueve el paso", () => {
    const action = block(api, `if (action === "save_conversation_options") {`, `if (action === "save_style_preference")`);
    assert.match(action, /await writeQualifyingConfigOptions\(bre, project\.id, \{\s+split_lead_request: body\.splitLeadRequest === true,\s+\.\.\.normalizeContactOfferPayload\(body\),/);
    assert.doesNotMatch(action, /current_step|invalidateFrom|lead_capture_fields|status:/);
    assert.match(action, /assertProjectAccess/);
});

test("Ajustes y el onboarding comparten el normalizador de la oferta y la escritura", () => {
    const contactOffer = block(api, `if (moduleKey === "contact_offer") {`, `if (moduleKey === "locations")`);
    assert.match(contactOffer, /normalizeContactOfferPayload\(payload\)/);
    assert.match(contactOffer, /writeQualifyingConfigOptions\(bre, project\.id/);
    const leadMessages = block(api, `if (moduleKey === "lead_messages") {`, `if (moduleKey === "contact_offer")`);
    assert.match(leadMessages, /writeQualifyingConfigOptions\(bre, project\.id/);
    const normalizer = block(api, "const normalizeContactOfferPayload = ", "const writeQualifyingConfigOptions = ");
    assert.match(normalizer, /CONTACT_OFFER_TEXT_MAX/);
    assert.match(normalizer, /\{\{/);
    assert.match(normalizer, /moment === "booking" \|\| moment === "data"/);
});

test("guardar el árbol nunca pisa las opciones de conversación", () => {
    const save = block(api, "const saveQualifyingTree = async", "\n        };\n");
    assert.doesNotMatch(save, /split_lead_request|offer_contact_/);
});

test("el cliente llama a la acción y el subpaso es el último en los dos caminos", () => {
    const client = read("src/features/onboarding-bre/infrastructure/OnboardingBreApiClient.ts");
    assert.match(client, /action: "save_conversation_options"/);
    const qualifying = read("src/features/onboarding-bre/ui/steps/QualifyingStep.tsx");
    assert.match(qualifying, /const SUB_STEPS = \[[^\]]*"configurar", "como_conversa"\] as const;/);
    assert.match(qualifying, /goSub\("como_conversa"\);/);
    const leadFields = read("src/features/onboarding-bre/ui/steps/LeadFieldsStep.tsx");
    assert.match(leadFields, /const SUB_STEPS = \[\.\.\.STANDARD_FIELD_KEYS, "propios", "como_conversa"\] as const;/);
    assert.match(leadFields, /sub\.go\("como_conversa"\);/);
    // Sin los datos guardados, «Cómo conversa» no se abre: su «Ahora no» avanza al siguiente paso.
    assert.match(leadFields, /disabled: !canConverse/);
});

test("sin fila de configuración, todo arranca apagado y con el momento recomendado", () => {
    const { conversationOptionsFromTree } = jiti("../../src/features/onboarding-bre/model/conversationOptions.ts");
    assert.deepEqual(conversationOptionsFromTree(null), {
        splitLeadRequest: false, contactOffer: { enabled: false, text: "", moment: "booking" },
    });
    const tree = { config: { enabled: true, maxQuestionsPerConversation: 3, splitLeadRequest: true,
        offerContactEnabled: true, offerContactText: "Llámeme", offerContactMoment: "data" }, questions: [] };
    assert.deepEqual(conversationOptionsFromTree(tree), {
        splitLeadRequest: true, contactOffer: { enabled: true, text: "Llámeme", moment: "data" },
    });
});
