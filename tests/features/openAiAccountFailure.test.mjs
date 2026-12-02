// La cuenta de OpenAI del negocio sin saldo o con la clave inválida (2026-12-02): la app y el correo avisan al negocio,
// Simplia no recibe la alerta, y la clave se prueba al guardarla. Origen: Metrovalores Casa de Valores, ejecuciones
// 231213 y 231237 de reuniones («You have no credits remaining»).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const backend = jiti("../../supabase/functions/_shared/openai-account-failure.ts");
const frontend = jiti("../../src/domain/lead/openAiAccountFailure.ts");
const { probeOpenAiKey } = jiti("../../supabase/functions/_shared/openai-key-probe.ts");
const { buildTeamNoticeEmail } = jiti("../../supabase/functions/_shared/handoff-email.ts");

// Textos literales de OpenAI. El primero es el de Metrovalores tal como lo guardó assistant_incidents.
const NO_CREDITS = "BOT_OPENAI_CHAT: You have no credits remaining. Add credits to continue using the API at https://platform.openai.com/settings/organization/billing/.";
const OVER_QUOTA = "You exceeded your current quota, please check your plan and billing details.";
const WHISPER_OVER_QUOTA = "429 - \"{\\n  \\\"error\\\": {\\n    \\\"message\\\": \\\"You exceeded your current quota\\\",\\n    \\\"type\\\": \\\"insufficient_quota\\\"";
const BAD_KEY = "Incorrect API key provided: [clave] You can find your API key at https://platform.openai.com/account/api-keys.";
const RATE_LIMIT = "Rate limit reached for gpt-4.1-mini in organization org-x on tokens per min (TPM): Limit 200000. Please try again in 1.2s.";

test("la app y el servidor usan la misma regla, copia exacta", () => {
    assert.equal(read("../../src/domain/lead/openAiAccountFailure.ts"), read("../../supabase/functions/_shared/openai-account-failure.ts"));
    for (const text of [NO_CREDITS, OVER_QUOTA, BAD_KEY, RATE_LIMIT, "", null]) {
        assert.equal(frontend.classifyOpenAiAccountFailure(text), backend.classifyOpenAiAccountFailure(text));
    }
});

test("reconoce sin saldo y clave inválida con los textos literales de OpenAI", () => {
    const { classifyOpenAiAccountFailure: classify } = backend;
    assert.equal(classify(NO_CREDITS), "no_credit");
    assert.equal(classify(OVER_QUOTA), "no_credit");
    assert.equal(classify(WHISPER_OVER_QUOTA), "no_credit");
    assert.equal(classify("billing_hard_limit_reached"), "no_credit");
    assert.equal(classify(BAD_KEY), "invalid_key");
    assert.equal(classify("{\"code\":\"invalid_api_key\"}"), "invalid_key");
});

test("lo que no es la cuenta del negocio sigue siendo de Simplia", () => {
    const { classifyOpenAiAccountFailure: classify } = backend;
    // Un 401 de Chatwoot o de la base no es la clave de OpenAI: con la regla vieja (\b401\b, «billing») lo habría sido.
    assert.equal(classify("CHANNEL: 401 - \"{\\\"error\\\":\\\"Unauthorized\\\"}\""), null);
    assert.equal(classify("BOT_LOAD_MEMORY: permission denied for table billing_settings"), null);
    assert.equal(classify(RATE_LIMIT), null, "un límite de velocidad es pasajero: sigue avisando");
    assert.equal(classify("timeout"), null);
});

test("solo calla la alerta si la falla vino de OpenAI y la clave es del negocio", () => {
    const owned = backend.businessOwnedOpenAiFailure;
    assert.equal(owned({ fromOpenAi: true, detail: NO_CREDITS, keySource: "customer" }), "no_credit");
    assert.equal(owned({ fromOpenAi: true, detail: BAD_KEY, keySource: "customer" }), "invalid_key");
    assert.equal(owned({ fromOpenAi: true, detail: NO_CREDITS, keySource: "simplia_trial" }), null, "la clave de la prueba es de Simplia");
    assert.equal(owned({ fromOpenAi: true, detail: NO_CREDITS, keySource: null }), null, "sin registro (Test 3, Test 4): de Simplia");
    assert.equal(owned({ fromOpenAi: false, detail: NO_CREDITS, keySource: "customer" }), null, "otro nodo con un texto parecido no cuenta");
    assert.equal(owned({ fromOpenAi: true, detail: RATE_LIMIT, keySource: "customer" }), null);
});

test("la causa viaja en lead_team_notices.detail y vuelve igual", () => {
    for (const failure of ["no_credit", "invalid_key"]) {
        assert.equal(backend.accountFailureFromNoticeDetail(backend.accountFailureNoticeDetail(failure)), failure);
    }
    assert.equal(backend.accountFailureFromNoticeDetail(null), null);
    assert.equal(backend.accountFailureFromNoticeDetail("Evento cancelado: true"), null);
});

test("la prueba al guardar la clave lee la respuesta de OpenAI", () => {
    const probe = backend.interpretOpenAiKeyProbe;
    assert.equal(probe(200, { data: [] }), "ok");
    assert.equal(probe(429, { error: { message: OVER_QUOTA, type: "insufficient_quota", code: "insufficient_quota" } }), "no_credit");
    assert.equal(probe(429, { error: { message: "You have no credits remaining. Add credits to continue using the API." } }), "no_credit");
    assert.equal(probe(401, { error: { message: BAD_KEY, code: "invalid_api_key" } }), "invalid_key");
    assert.equal(probe(401, null), "invalid_key", "a esta llamada solo le contesta 401 la propia clave");
    assert.equal(probe(429, { error: { message: RATE_LIMIT, code: "rate_limit_exceeded" } }), "unverified");
    assert.equal(probe(500, null), "unverified");
    assert.equal(probe(403, { error: { message: "You are not allowed to sample from this model" } }), "unverified");
});

test("la prueba hace una sola llamada facturable mínima y nunca rompe el guardado", async () => {
    const calls = [];
    const fakeFetch = async (url, init) => {
        calls.push({ url, init });
        return new Response(JSON.stringify({ error: { message: OVER_QUOTA, code: "insufficient_quota" } }), { status: 429 });
    };
    assert.equal(await probeOpenAiKey("sk-test", fakeFetch), "no_credit");
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://api.openai.com/v1/embeddings");
    assert.deepEqual(JSON.parse(calls[0].init.body), { model: "text-embedding-3-small", input: "ok" });
    assert.equal(calls[0].init.headers.Authorization, "Bearer sk-test");
    assert.equal(await probeOpenAiKey("sk-test", async () => { throw new Error("red caída"); }), "unverified");
    assert.equal(await probeOpenAiKey("sk-test", async () => new Response("<html>", { status: 502 })), "unverified");
});

test("el guardado rechaza una clave que OpenAI no acepta y devuelve el resultado", () => {
    const source = read("../../supabase/functions/organization-integrations-api/index.ts");
    const action = source.slice(source.indexOf('action === "save_bot_openai_key"'), source.indexOf('action === "request_activation"'));
    assert.ok(action.indexOf("probeOpenAiKey(apiKey)") < action.indexOf("set_organization_secret"), "se prueba antes de guardar");
    assert.match(action, /keyCheck === "invalid_key"[\s\S]*status: 400/);
    assert.match(action, /jsonResponse\(\{ ok: true, keyCheck/);
});

test("el registro del incidente decide la alerta y deja la causa para el correo", () => {
    const source = read("../../supabase/functions/qualification-runtime-api/index.ts");
    const action = source.slice(source.indexOf('action === "record_assistant_incident"'), source.indexOf('action === "notify_team"'));
    assert.match(action, /fromOpenAi: body\?\.source === "openai"/);
    assert.match(action, /from\("organization_openai_bot_key_state"\)/);
    assert.match(action, /p_detail: accountFailure \? accountFailureNoticeDetail\(accountFailure\) : null/);
    assert.match(action, /alertSimplia: accountFailure === null/);
    const dispatcher = read("../../supabase/functions/qualification-handoff-dispatcher/index.ts");
    assert.match(dispatcher, /accountFailure: accountFailureFromNoticeDetail\(notice\.detail\)/);
});

test("el correo al negocio dice la causa y cómo arreglarla", () => {
    const base = { kind: "model_failed", businessName: "Metrovalores", conversationId: "4", dashboardUrl: "https://simplialeads.com", leadName: "Ana" };
    const noCredit = buildTeamNoticeEmail({ ...base, accountFailure: "no_credit" });
    assert.match(noCredit.subject, /^Urgente: su asistente no puede responder \(Ana está esperando\)/);
    assert.match(noCredit.text, /se quedó sin saldo/);
    assert.match(noCredit.text, /platform\.openai\.com → Settings → Billing/);
    assert.match(noCredit.text, /no podrá responder a ningún cliente/);
    const badKey = buildTeamNoticeEmail({ ...base, accountFailure: "invalid_key" });
    assert.match(badKey.text, /Asistente de Ventas → Cuenta y objetivo/);
    const plain = buildTeamNoticeEmail(base);
    assert.match(plain.subject, /^Ana escribió y el asistente no pudo responder/, "sin causa de cuenta, el correo de siempre");
    assert.doesNotMatch(plain.text, /OpenAI/);
    const booking = buildTeamNoticeEmail({ ...base, kind: "booking_failed", accountFailure: "no_credit" });
    assert.doesNotMatch(booking.text, /sin saldo/, "la causa solo aplica a model_failed");
});
