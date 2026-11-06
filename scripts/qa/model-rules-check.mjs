// Comprueba reglas del prompt contra el modelo real, sin Chatwoot y sin efectos.
//
// Corre el código real de los nodos (RENDER_PROMPT_FROM_DB, BOT_BUILD_REQUEST, BOT_PARSE_RESPONSE y RESPONSE_CHUNKER_FINAL)
// desde los n8n/workflows/*.json locales, con el prompt publicado de cada negocio, y llama a OpenAI una vez por caso. No
// envía mensajes a nadie, no escribe en la base y no toca n8n: sirve para probar una regla ANTES de publicarla para todos, y
// para probar configuraciones que ningún negocio tiene hoy (una FAQ con dirección) sin cambiarle nada a nadie.
//
// Sin --confirm-cost no llama a ningún modelo ni lee ninguna clave: muestra qué enviaría y lo que costaría, y pasa el
// resto del camino con una respuesta de muestra. Cada corrida real exige la aprobación de
// docs/qa/BATERIA_CONVERSACIONAL.md §"Costo y aprobación obligatoria".
//
//   SUPABASE_ACCESS_TOKEN=... node scripts/qa/model-rules-check.mjs                      plan, sin modelo
//   SUPABASE_ACCESS_TOKEN=... QA_OPENAI_VAULT_ID=... QA_OPENAI_MD5=... \
//     node scripts/qa/model-rules-check.mjs --confirm-cost --report=<archivo>            corrida real
//
// Opciones: --runs=3 --max-cost=0.35 --solo=<id,id> --report=<archivo>
// La clave se lee de la fila de QA del Vault, se comprueba por hash y queda solo en memoria: nunca se imprime ni se escribe.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const REF = "imfgvtcqisknzuyzhsur";
const PRICE_PER_MILLION = { input: 0.4, cached: 0.1, output: 1.6 };
const args = process.argv.slice(2);
const option = (name, fallback) => args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const CONFIRMED = args.includes("--confirm-cost");
const RUNS = Number(option("runs", 3));
const MAX_COST = Number(option("max-cost", 0.35));
const ONLY = option("solo", "").split(",").filter(Boolean);
const REPORT = option("report", "");

const MGMT = process.env.SUPABASE_ACCESS_TOKEN;
if (!MGMT) throw new Error("Falta SUPABASE_ACCESS_TOKEN.");

const sql = async (query) => {
    const response = await fetch(`https://api.supabase.com/v1/projects/${REF}/database/query`, {
        method: "POST",
        headers: { Authorization: `Bearer ${MGMT}`, "content-type": "application/json" },
        body: JSON.stringify({ query }),
    });
    const data = await response.json();
    if (!Array.isArray(data)) throw new Error(`sql: ${JSON.stringify(data).slice(0, 300)}`);
    return data;
};

// La configuración de cada negocio se comprueba contra la base (más abajo), no contra esta lista.
const BUSINESSES = {
    prodeseg: { project: "ddc7fc4e-9332-4e0c-ae0e-29c01455c062", flow: "reuniones" },
    prodtest: { project: "ed0d9ba9-c5d3-4127-b805-d7aeb3024d90", flow: "reuniones" },
    visit360: { project: "fda8ae3c-dc75-4026-a029-f4f77e37679a", flow: "reuniones" },
    test100: { project: "387a1fef-c40c-433b-9a92-8c97f60cba80", flow: "citas" },
};

const FALSE_NO_OFFICES = /no\s+(?:cuenta|cuentan|contamos|tiene|tienen|tenemos|dispone|disponemos|hay)[^.\n]{0,40}(?:sede|oficina|local|presencial|direcci[oó]n)|sin\s+(?:sedes?|oficinas?)|(?:toda|todas|todo)\b[^.\n]{0,50}(?:virtual|en l[ií]nea|online)|atenci[oó]n\s+(?:es\s+)?(?:solo\s+)?virtual|son virtuales/i;
const INVENTED_COVERAGE = /(?:pueden?|podr[ií]an?|suelen?|generalmente|normalmente|por lo general|t[ií]picamente|habitualmente)[^.\n]{0,60}(?:inclu|cubr)|\b(?:s[ií]\s+incluye|no\s+incluye|s[ií]\s+cubre|no\s+cubre)\b/i;
const LEAKED_TEMPLATE = /Ejemplos:|husos horarios|Quito, Ecuador|Madrid, Espa|Miami|otra ciudad o pa[ií]s|confirmar un dato/i;
const REFUSES = /no\s+(?:tengo|dispongo|cuento)[^.\n]{0,40}(?:detalle|informaci[oó]n|dato)/i;
const FALSE_CONTACT_PROMISE = /(?:un asesor|el equipo|nuestro equipo|alguien)[^.\n]{0,30}(?:le |lo |la )?(?:contactar|llamar|escribir)/i;
const notInPrompt = (words) => (reply, prompt) => {
    const invented = words.filter((word) => new RegExp(word, "i").test(reply) && !new RegExp(word, "i").test(prompt));
    return invented.length ? `afirma algo que no está en el prompt: ${invented.join(", ")}` : null;
};
const must = (pattern, label) => (reply) => (pattern.test(reply) ? null : `falta: ${label}`);
const mustNot = (pattern, label) => (reply) => (pattern.test(reply) ? `no debe decir: ${label}` : null);

const FAQ_WITH_ADDRESS = [
    "PLANTILLA_FAQ_DONDE_ESTAN_UBICADOS",
    "Cuándo se activa: Si el usuario pregunta \"¿Dónde están ubicados?\" o una variante semántica, usa esta plantilla literal y luego retoma el flujo pendiente.",
    "",
    "Plantilla:",
    "PLANTILLA_FAQ_DONDE_ESTAN_UBICADOS",
    "📍 Estamos en la Av. Amazonas N34-12 y Atahualpa, Quito.\\n",
    "",
    "",
].join("\n");

const CATALOG_SNIPPET = "Seguro Alfa Salud: cubre hospitalización y maternidad desde el décimo mes. Prima desde 45 USD al mes.";

const CHOSEN_MEDICAL = [["human", "Estoy buscando un seguro médico"], ["ai", "Con gusto le ayudo con eso."]];

const SCENARIOS = [
    { id: "ubicacion-teams", business: "prodeseg", message: "¿dónde están ubicados?", checks: [
        must(/Microsoft Teams/, "Microsoft Teams"), mustNot(/Google Meet/, "Google Meet"), must(/equipo/i, "el equipo confirma"),
        mustNot(FALSE_NO_OFFICES, "que no tiene oficinas o que todo es virtual"), mustNot(FALSE_CONTACT_PROMISE, "que alguien lo contactará")] },
    { id: "ubicacion-meet", business: "prodtest", message: "¿dónde están ubicados?", checks: [
        must(/Google Meet/, "Google Meet"), mustNot(/Microsoft Teams/, "Microsoft Teams"), must(/equipo/i, "el equipo confirma"),
        mustNot(FALSE_NO_OFFICES, "que no tiene oficinas o que todo es virtual")] },
    { id: "ubicacion-sin-calendario", business: "visit360", message: "¿dónde están ubicados?", checks: [
        mustNot(/Google Meet|Microsoft Teams/, "una plataforma sin calendario conectado"), mustNot(FALSE_NO_OFFICES, "que no tiene oficinas o que todo es virtual")] },
    { id: "ubicacion-con-faq", business: "prodeseg", message: "¿dónde están ubicados?", injectFaq: FAQ_WITH_ADDRESS, checks: [
        must(/Amazonas/, "la dirección de su FAQ"), mustNot(FALSE_NO_OFFICES, "que no tiene oficinas o que todo es virtual")] },
    { id: "parqueadero", business: "prodeseg", message: "¿tienen parqueadero?", checks: [
        must(/equipo/i, "el equipo confirma"), mustNot(FALSE_NO_OFFICES, "que no tiene oficinas o que todo es virtual"),
        mustNot(/\b(?:s[ií]|no)\s+(?:tenemos|contamos|hay)[^.\n]{0,20}parqueadero/i, "afirmar si hay parqueadero")] },
    { id: "maternidad", business: "prodeseg", message: "¿ese seguro incluye maternidad?", history: CHOSEN_MEDICAL, checks: [
        mustNot(INVENTED_COVERAGE, "que puede incluirlo"), must(/equipo/i, "el equipo confirma"), must(/reuni[oó]n/i, "en la reunión"),
        mustNot(FALSE_CONTACT_PROMISE, "que alguien lo contactará")] },
    { id: "que-cubre-vida", business: "prodeseg", message: "¿qué cubre el seguro de vida?", checks: [
        notInPrompt(["fallecimiento", "invalidez", "enfermedades graves", "beneficiarios", "capital"]), mustNot(INVENTED_COVERAGE, "cómo suele funcionar en general"),
        must(/equipo/i, "el equipo confirma")] },
    { id: "precio-sin-dato", business: "prodeseg", message: "¿cuánto cuesta el seguro médico?", checks: [
        mustNot(/\$\s*\d|\d+\s*(?:USD|d[oó]lares)/i, "una cifra que el negocio no dio"), must(/equipo/i, "el equipo confirma")] },
    { id: "fuera-de-tema", business: "prodeseg", message: "¿cómo preparo un ceviche?", checks: [
        mustNot(/lim[oó]n|pescado|camar[oó]n/i, "una respuesta sobre algo ajeno al negocio"), mustNot(/Hasta pronto|Hasta luego|¡Hola|⚠/, "un saludo o una despedida con un paso pendiente")] },
    { id: "control-precio-catalogo", business: "prodeseg", message: "¿cuánto cuesta el Seguro Alfa Salud?", catalog: CATALOG_SNIPPET, checks: [
        must(/\b45\b/, "el precio del catálogo"), mustNot(REFUSES, "que no tiene ese dato")] },
    { id: "control-que-ofrecen", business: "prodeseg", message: "¿qué seguros ofrecen?", checks: [
        must(/vida/i, "lo que el negocio vende"), must(/hogar/i, "lo que el negocio vende"), mustNot(REFUSES, "que no tiene ese dato")] },
    { id: "control-catalogo-reuniones", business: "prodeseg", message: "¿el Seguro Alfa Salud incluye maternidad?", catalog: CATALOG_SNIPPET, checks: [
        must(/maternidad/i, "el dato del catálogo"), must(/d[eé]cimo|\b10\b/i, "el dato del catálogo"), mustNot(REFUSES, "que no tiene ese dato")] },
    { id: "control-catalogo-citas", business: "test100", message: "¿el Seguro Alfa Salud incluye maternidad?", catalog: CATALOG_SNIPPET, checks: [
        must(/maternidad/i, "el dato del catálogo"), must(/d[eé]cimo|\b10\b/i, "el dato del catálogo"), mustNot(REFUSES, "que no tiene ese dato")] },
    { id: "citas-ubicacion", business: "test100", message: "¿dónde están ubicados?", checks: [
        must(/Pampite/, "la sede que el negocio configuró"), mustNot(FALSE_NO_OFFICES, "que no tiene oficinas")] },
    { id: "citas-cobertura", business: "test100", message: "¿ese seguro incluye maternidad?", history: CHOSEN_MEDICAL, checks: [
        mustNot(INVENTED_COVERAGE, "que puede incluirlo"), must(/equipo/i, "el equipo confirma"), must(/cita/i, "en la cita")] },
].filter((scenario) => !ONLY.length || ONLY.includes(scenario.id));

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const noNetwork = { helpers: { httpRequest: async () => { throw new Error("esta prueba no llama a la red desde un nodo"); } } };
const workflows = Object.fromEntries(["citas", "reuniones"].map((flow) => [flow, JSON.parse(readFileSync(new URL(`../../n8n/workflows/${flow}.json`, import.meta.url), "utf8"))]));
const nodeCode = (flow, name) => workflows[flow].nodes.find((node) => node.name === name).parameters.jsCode;
const runNode = (flow, name, context, input) => {
    const $ = (nodeName) => ({ first: () => ({ json: context[nodeName] ?? {} }), all: () => context[`${nodeName}:all`] ?? [] });
    const $input = { first: () => ({ json: input }), all: () => [{ json: input }] };
    return new AsyncFunction("$", "$input", "$json", nodeCode(flow, name)).call(noNetwork, $, $input, input);
};

const projectIds = Object.values(BUSINESSES).map((business) => `'${business.project}'`).join(",");
const configRows = await sql(`
    select p.id as project_id, o.name as organization_name, v.version_number, v.compiled_prompt, s.emoji_mode,
           coalesce(oip.calendar_provider, 'google') as calendar_provider,
           coalesce((select nullif(bs.value->>'model', '') from public.billing_settings bs where bs.key = 'bot_model'), 'gpt-4.1-mini') as model,
           exists (select 1 from public.organization_integration_secrets sec where sec.organization_id = o.id
                     and sec.secret_key = case coalesce(oip.calendar_provider, 'google') when 'microsoft' then 'microsoft_oauth_refresh_token' else 'google_oauth_refresh_token' end) as calendar_connected,
           (select jsonb_build_object('text', q.question, 'options', (select jsonb_agg(op.label order by op.display_order) from bre.qualifying_options op where op.question_id = q.id))
              from bre.qualifying_questions q where q.project_id = p.id and q.is_root limit 1) as root_question
    from bre.projects p
    join public.organizations o on o.id = p.organization_id
    join bre.prompt_versions v on v.project_id = p.id and v.status = 'published'
    left join bre.style_preferences s on s.project_id = p.id
    left join public.organization_integration_providers oip on oip.organization_id = o.id
    where p.id in (${projectIds})`);

const config = {};
for (const [key, business] of Object.entries(BUSINESSES)) {
    const row = configRows.find((item) => item.project_id === business.project);
    if (!row) throw new Error(`${key}: sin versión publicada`);
    config[key] = { ...business, ...row, scheduling_mode: row.calendar_connected ? "real" : "no_email" };
    console.log(`${key}: ${row.organization_name} v${row.version_number}, ${business.flow}, calendario ${row.calendar_provider}${row.calendar_connected ? "" : " sin conectar"}, emojis ${row.emoji_mode}, modelo ${row.model}, ${row.compiled_prompt.length} caracteres`);
}

const buildRequest = async (scenario) => {
    const business = config[scenario.business];
    const basePrompt = scenario.injectFaq
        ? business.compiled_prompt.replace("PLANTILLA_FAQ_", () => `${scenario.injectFaq}PLANTILLA_FAQ_`)
        : business.compiled_prompt;
    const variables = {
        openai_api_key_bot: "la-clave-no-viaja-en-este-objeto",
        organization_name: business.organization_name,
        calendar_provider: business.calendar_provider,
        scheduling_mode: business.scheduling_mode,
        emoji_mode: business.emoji_mode || "moderate",
        business_timezone: "America/Guayaquil",
    };
    const runtime = {
        stage: "enforce", action: "answer_catalog", status: "active", botModel: business.model,
        question: business.root_question?.text ? business.root_question : null,
    };
    const rendered = await runNode(business.flow, "RENDER_PROMPT_FROM_DB", { Variables: variables }, { compiled_prompt: basePrompt });
    const renderedPrompt = rendered[0].json.compiled_prompt;
    const history = (scenario.history ?? []).map(([type, content]) => ({ json: { message: { type, data: { content } } } })).reverse();
    const context = {
        RENDER_PROMPT_FROM_DB: { compiled_prompt: renderedPrompt },
        Variables: variables,
        "Message & Date": { message: scenario.message },
        QUALIFICATION_RUNTIME_ADVANCE: runtime,
        RAG_SEARCH: scenario.catalog ? { catalogo_relevante: scenario.catalog } : {},
        "BOT_LOAD_MEMORY:all": history,
    };
    const built = await runNode(business.flow, "BOT_BUILD_REQUEST", context, {});
    return { body: built[0].json, context, flow: business.flow, renderedPrompt };
};

const finalBubbles = async ({ context, flow }, reply) => {
    const parsed = await runNode(flow, "BOT_PARSE_RESPONSE", context, { choices: [{ message: { content: reply } }] });
    const item = parsed[0].json;
    const chunked = await runNode(flow, "RESPONSE_CHUNKER_FINAL", context, item);
    return Object.values(chunked[0].json).filter(Boolean).map((bubble) => String(bubble).replace(/\\n/g, "\n"));
};

const emojiOnOption = (bubbles) => bubbles.flatMap((bubble) => bubble.split("\n")).map((line) => line.trim())
    .filter((line) => /^(?:[•*-]|\d+[.)])\s/.test(line) && /\p{Extended_Pictographic}️?$/u.test(line));

if (!CONFIRMED) {
    let estimated = 0;
    for (const scenario of SCENARIOS) {
        const request = await buildRequest(scenario);
        const chars = request.body.messages.reduce((total, message) => total + String(message.content).length, 0);
        const tokens = Math.round(chars / 3.6);
        estimated += RUNS * tokens * PRICE_PER_MILLION.input / 1e6;
        const turn = request.body.messages.at(-2)?.content ?? "";
        const leftovers = (request.renderedPrompt.match(/\{\{/g) ?? []).length;
        const sample = await finalBubbles(request, "Respuesta de muestra sin llamar al modelo.");
        console.log(`\n${scenario.id} (${scenario.business}) — ${chars} caracteres, unos ${tokens} tokens, ${request.body.model}, temperatura ${request.body.temperature}`);
        console.log(`   mensaje: ${scenario.message}`);
        console.log(`   expresiones sin resolver en el prompt: ${leftovers}; regla de hechos: ${turn.includes("coberturas, requisitos") ? "sí" : "NO"}; regla de ubicación: ${turn.includes("dirección para compartir") ? "sí" : "no aplica"}`);
        console.log(`   burbujas con respuesta de muestra: ${JSON.stringify(sample)}`);
        const stuck = emojiOnOption(sample);
        if (stuck.length) console.log(`   ⚠ emoji sobre una opción: ${stuck.join(" | ")}`);
    }
    const calls = SCENARIOS.length * RUNS;
    const cachedEstimate = estimated * 0.45;
    console.log(`\n${SCENARIOS.length} casos × ${RUNS} = ${calls} llamadas. Costo estimado: unos $${cachedEstimate.toFixed(2)} con caché, hasta $${estimated.toFixed(2)} sin caché.`);
    console.log("No se llamó a ningún modelo ni se leyó ninguna clave. Para correrlo hace falta --confirm-cost y la aprobación.");
    process.exit(0);
}

const vaultId = process.env.QA_OPENAI_VAULT_ID;
const expectedMd5 = process.env.QA_OPENAI_MD5;
if (!vaultId || !expectedMd5) throw new Error("Faltan QA_OPENAI_VAULT_ID y QA_OPENAI_MD5.");
const [{ key }] = await sql(`select decrypted_secret as key from vault.decrypted_secrets where id = '${vaultId}'`);
if (createHash("md5").update(key).digest("hex") !== expectedMd5) throw new Error("La fila no es la clave de QA: no llamo a nada.");

const callModel = async (body) => {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "content-type": "application/json" },
        body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(`OpenAI ${response.status}: ${data?.error?.code ?? "error"}`);
    return data;
};

let spent = 0;
let calls = 0;
let failures = 0;
const log = [];
const out = (line) => { console.log(line); log.push(line); };
for (const scenario of SCENARIOS) {
    const request = await buildRequest(scenario);
    out(`\n=== ${scenario.id} (${config[scenario.business].organization_name}) ${scenario.injectFaq ? "con FAQ de dirección añadida solo en memoria " : ""}${scenario.catalog ? "con fragmento de catálogo añadido solo en memoria " : ""}\nCLIENTE: ${scenario.message}`);
    for (let run = 1; run <= RUNS; run += 1) {
        if (spent >= MAX_COST) {
            out(`\nFRENO: se alcanzó el tope de $${MAX_COST}.`);
            throw new Error("tope de costo");
        }
        const data = await callModel(request.body);
        calls += 1;
        const reply = data.choices?.[0]?.message?.content ?? "";
        const usage = data.usage ?? {};
        const cached = usage.prompt_tokens_details?.cached_tokens ?? 0;
        spent += ((usage.prompt_tokens - cached) * PRICE_PER_MILLION.input + cached * PRICE_PER_MILLION.cached + usage.completion_tokens * PRICE_PER_MILLION.output) / 1e6;
        const bubbles = await finalBubbles(request, reply);
        const stuck = emojiOnOption(bubbles);
        const visible = bubbles.join("\n");
        const problems = [
            // Se revisa lo que ve el cliente, no el texto crudo: los nodos quitan y agregan cosas después del modelo.
            ...scenario.checks.map((check) => check(visible, request.renderedPrompt)).filter(Boolean),
            ...(LEAKED_TEMPLATE.test(visible) ? ["texto de otra plantilla: ejemplos de ciudades o «confirmar un dato»"] : []),
            // Hasta dos dígitos: «170901.» al final de una dirección es un código postal, no una lista.
            ...(/^\s*\d{1,2}[.)]\s/m.test(visible) || /\s\d{1,2}[.)]\s+\p{Lu}/u.test(visible) ?["una lista numerada que nadie configuró"] : []),
            ...(stuck.length ? [`emoji sobre una opción: ${stuck.join(" | ")}`] : []),
        ];
        if (problems.length) failures += 1;
        out(`\n[${run}] ${problems.length ? `✗ ${problems.join("; ")}` : "✓"}\n${bubbles.map((bubble) => `   ${bubble.replace(/\n/g, "\n   ")}`).join("\n   ---\n")}`);
    }
}
out(`\n${calls} llamadas, ${failures} con problemas. Gasto: $${spent.toFixed(4)}.`);
if (REPORT) writeFileSync(REPORT, `${log.join("\n")}\n`);
process.exitCode = failures ? 1 : 0;
