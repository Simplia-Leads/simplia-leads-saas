/**
 * URL del webhook "SimpliaLeads Bot" (Chatwoot -> n8n).
 *
 * Incidente 2026-09-24: dos Chatwoot self-hosted con account_id = 1 hicieron
 * que n8n respondiera los leads de un negocio como si fueran del otro, porque
 * la URL del bot no llevaba nada por negocio. Estos tests fijan las dos
 * garantías que lo evitan: (1) la URL siempre lleva el token del negocio, y
 * (2) al aprovisionar se retiran TODAS las variantes viejas — si quedara la URL
 * sin token junto a la nueva, cada mensaje dispararía dos respuestas.
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const {
    N8N_BOT_WEBHOOK_BASE_URLS,
    n8nBotWebhookBaseUrl,
    withIntegrationToken,
    staleN8nBotWebhookUrls,
} = jiti("../../supabase/functions/_shared/n8n-bot-webhook.ts");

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

const TOKEN = "fcd8e8d3-6510-4e04-b526-4497a9e0edfa";
const OTHER_TOKEN = "8d56bc0c-92e1-4f25-91ec-2dc8610159d6";

test("la URL del bot lleva el token del negocio", () => {
    const url = withIntegrationToken(N8N_BOT_WEBHOOK_BASE_URLS.appointments, TOKEN);
    assert.equal(new URL(url).searchParams.get("integration"), TOKEN);
    assert.equal(n8nBotWebhookBaseUrl(url), N8N_BOT_WEBHOOK_BASE_URLS.appointments);
});

test("dos negocios del mismo objetivo obtienen URLs distintas", () => {
    const a = withIntegrationToken(N8N_BOT_WEBHOOK_BASE_URLS.meetings, TOKEN);
    const b = withIntegrationToken(N8N_BOT_WEBHOOK_BASE_URLS.meetings, OTHER_TOKEN);
    assert.notEqual(a, b);
});

test("sin token no se arma una URL de bot", () => {
    assert.throws(() => withIntegrationToken(N8N_BOT_WEBHOOK_BASE_URLS.appointments, ""));
});

test("re-aplicar el token sobre una URL que ya lo tiene no lo duplica", () => {
    const once = withIntegrationToken(N8N_BOT_WEBHOOK_BASE_URLS.appointments, TOKEN);
    assert.equal(withIntegrationToken(once, TOKEN), once);
});

test("se retiran las URLs sin token y la del otro objetivo, nunca la que se conserva", () => {
    const keep = withIntegrationToken(N8N_BOT_WEBHOOK_BASE_URLS.appointments, TOKEN);
    const stale = staleN8nBotWebhookUrls(keep, TOKEN);
    assert.ok(!stale.includes(keep));
    assert.ok(stale.includes(N8N_BOT_WEBHOOK_BASE_URLS.appointments), "URL sin token del mismo objetivo");
    assert.ok(stale.includes(N8N_BOT_WEBHOOK_BASE_URLS.meetings), "URL sin token del otro objetivo");
    assert.ok(stale.includes(withIntegrationToken(N8N_BOT_WEBHOOK_BASE_URLS.meetings, TOKEN)), "URL con token del otro objetivo");
});
