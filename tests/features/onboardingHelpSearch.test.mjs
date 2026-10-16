/**
 * Onboarding "¿Te ayudo?" — local search over the curated knowledge base, no
 * model calls. Guards that real questions land on real answers, that the
 * current step is preferred, and that an unrelated question gets "no answer"
 * (and the WhatsApp fallback) instead of a confident wrong one.
 */
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url, { alias: { "@": fileURLToPath(new URL("../../src", import.meta.url)) } });
const search = jiti("../../src/features/onboarding-bre/model/onboardingHelpSearch.ts");
const { ONBOARDING_HELP_KNOWLEDGE: kb } = jiti("../../src/features/onboarding-bre/model/onboardingHelpKnowledge.ts");
const support = jiti("../../src/features/onboarding-bre/model/onboardingSupport.ts");

const top = (query, stage) => search.searchOnboardingHelp(kb, query, stage)[0]?.entry.id;

assert.ok(kb.length > 50, "knowledge base covers steps, facts and guide FAQs");
assert.equal(new Set(kb.map((entry) => entry.id)).size, kb.length, "entry ids are unique");
for (const entry of kb) assert.ok(entry.question.trim() && entry.answer.trim(), `${entry.id} has question and answer`);

// Real questions, with and without accents / capitals.
assert.equal(top("¿Qué es el LTV?", "internal"), "ltv");
assert.equal(top("que es el cac", "internal"), "cac");
assert.equal(top("QUÉ PONGO EN ZONA HORARIA", "agenda"), "timezone");
assert.equal(top("¿se pierde lo que escribí si cambio de paso?", "catalog"), "drafts");
assert.equal(top("conecto gmail o outlook", "connect"), "gmail-or-outlook");
assert.equal(top("tengo que poner meta capi", "connect"), "meta-optional");
assert.equal(top("cuanto tarda el analisis", "processing"), "analysis-time");

// The current step wins when the question fits several steps.
assert.match(top("que hago aqui en este paso", "style"), /^style-/);
assert.match(top("que hago aqui en este paso", "catalog"), /^catalog-/);

// Nothing relevant: no answer, so the panel offers support instead of guessing.
assert.deepEqual(search.searchOnboardingHelp(kb, "receta de pan de banano", "catalog"), []);
assert.deepEqual(search.searchOnboardingHelp(kb, "   ", "catalog"), []);

const supportUrl = new URL(support.buildOnboardingSupportWhatsAppUrl("catalog", "¿Cuánto cuesta el seguro vehicular?"));
assert.equal(supportUrl.hostname, "wa.me");
assert.equal(supportUrl.pathname, "/593980267544");
assert.match(supportUrl.searchParams.get("text"), /Sección: Qué vendes\./);
assert.match(supportUrl.searchParams.get("text"), /Paso: ¿Qué vendes\?/);
assert.match(supportUrl.searchParams.get("text"), /Pregunta: ¿Cuánto cuesta el seguro vehicular\?/);

console.log(`onboardingHelpSearch: ${kb.length} entries OK`);
