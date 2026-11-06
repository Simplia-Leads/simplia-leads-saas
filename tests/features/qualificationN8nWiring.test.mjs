import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const runtimeApi = readFileSync(new URL(
    '../../supabase/functions/qualification-runtime-api/index.ts', import.meta.url), 'utf8');
const classifier = readFileSync(new URL(
    '../../supabase/functions/_shared/qualification-classifier.ts', import.meta.url), 'utf8');
const turnPolicy = readFileSync(new URL(
    '../../supabase/functions/_shared/qualification-turn-policy.ts', import.meta.url), 'utf8');

test('el navegador puede consultar «Marcar SQL»: el motor responde a la consulta previa de CORS', () => {
    // Desde el 2026-10-12 no podía: human_eligibility fallaba y ensuciaba la consola cada vez que se abría un historial.
    assert.ok(runtimeApi.indexOf('req.method === "OPTIONS"') > -1, 'falta responder la consulta previa');
    assert.ok(runtimeApi.indexOf('req.method === "OPTIONS"') < runtimeApi.indexOf('req.method !== "POST"'), 'la consulta previa tiene que ir antes de exigir POST');
    const headers = runtimeApi.slice(runtimeApi.indexOf('const corsHeaders'), runtimeApi.indexOf('const json ='));
    for (const header of ['authorization', 'x-client-info', 'apikey', 'content-type']) {
        assert.match(headers, new RegExp(header), `supabase.functions.invoke envía ${header}`);
    }
    assert.match(runtimeApi, /const json = [\s\S]{0,120}\.\.\.corsHeaders/, 'las respuestas también llevan las cabeceras');
});

test('«Marcar SQL» sigue oculto sin hora de corte: corregir CORS no cambia el cobro de ningún negocio', () => {
    const eligibility = runtimeApi.slice(runtimeApi.indexOf('requestedAction === "human_eligibility"'));
    assert.ok(eligibility.indexOf('new_rule_not_active') > -1);
    assert.ok(eligibility.indexOf('new_rule_not_active') < eligibility.indexOf('eligible: true'), 'la hora de corte se comprueba antes de ofrecer el botón');
});

test('los avisos del asistente van al negocio: sin correos configurados, a su dueño, y a Simplia solo si no tiene', () => {
    // Hasta el 2026-11-06 «un lead solicita ayuda» y «una cita fue cancelada» de PRODESEG se iban a un Gmail de Simplia.
    for (const flow of ['citas', 'reuniones']) {
        const workflow = JSON.parse(readFileSync(new URL(`../../n8n/workflows/${flow}.json`, import.meta.url), 'utf8'));
        const lines = workflow.nodes.find((node) => node.name === 'Resolve Business').parameters.query.split('\n');
        const select = (alias) => lines.find((line) => line.trimEnd().endsWith(`as ${alias},`));
        for (const alias of ['error_email', 'doubts_email', 'cancellation_email']) {
            const owner = select(alias).indexOf('public.organization_owner_email(oca.organization_id)');
            assert.ok(owner > -1, `${flow}: ${alias} no usa al dueño`);
            assert.ok(owner > select(alias).indexOf(`ons.${alias}`), `${flow}: ${alias}: lo que configuró el negocio va primero`);
            assert.ok(owner < select(alias).indexOf('gmail.com'), `${flow}: ${alias}: Simplia solo si no hay dueño`);
        }
        assert.match(select('notification_email'), /public\.organization_owner_email/, `${flow}: en citas, el aviso de reserva no le llegaba a nadie`);
    }
});

test('el primer turno se interpreta contra la P1 publicada, no contra palabras comerciales fijas', () => {
    assert.match(turnPolicy, /tree\.questions\.find\(\(item\) => item\.isRoot\)/);
    assert.match(turnPolicy, /if \(!state\) return \{ text: message, intent: "advance" \};/, 'una pregunta sin mostrar no llega al modelo');
    assert.doesNotMatch(turnPolicy, /intent:\s*\/\\b\(cotiz\|agend\|reserv\|asesoria/);
    assert.match(turnPolicy, /intent: state \? "answer" : "advance",\s*selectedOptionKeys: matched/);
    assert.match(runtimeApi, /interpretQualifyingMessage\(/, 'el runtime usa la política que corre el simulador');
    assert.match(runtimeApi, /planHandoffReentry\(/, 'el runtime usa la política que corre el simulador');
});

test('el clasificador semántico no contiene ejemplos de un sector específico', () => {
    assert.doesNotMatch(classifier, /unasked_root/, 'el clasificador solo ve preguntas ya mostradas');
    assert.match(classifier, /sinónimos, abreviaturas o describa su significado/);
    assert.doesNotMatch(classifier, /vehicular|vivienda|seguro|cotizaci[oó]n|asesor[ií]a/i);
});

test('una consulta informativa inicial abre y persiste el siguiente paso comercial', () => {
    assert.match(runtimeApi, /An informational answer must never leave the commercial flow/);
    assert.match(runtimeApi, /advanceQualifyingTurn\(request\.tree_snapshot, null,[\s\S]*intent: "advance"/);
    assert.match(runtimeApi, /p_action: "answer_catalog"/);
    assert.match(runtimeApi, /continueToBooking: next\.action === "ready_to_book"/);
});

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const workflows = ['citas', 'reuniones'];
for (const flow of workflows) {
    const workflow = JSON.parse(readFileSync(new URL(`../../n8n/workflows/${flow}.json`, import.meta.url)));
    const nodes = new Map(workflow.nodes.map((node) => [node.name, node]));
    // La salida de error hacia el aviso no es un camino alterno: avisa al cliente, lanza y corta la ejecución.
    const outgoing = (name) => (workflow.connections[name]?.main || []).flat().map((edge) => edge.node)
        .filter((target) => target !== 'ASSISTANT_FAILURE_NOTICE');
    const incoming = (name) => Object.entries(workflow.connections).flatMap(([from, edges]) =>
        (edges.main || []).flat().filter((edge) => edge.node === name).map(() => from));
    for (const [from, edges] of Object.entries(workflow.connections)) {
        for (const edge of (edges.main || []).flat()) {
            assert(nodes.has(edge.node), `${flow}: ${from} points to missing node ${edge.node}`);
        }
    }
    for (const name of ['QUALIFICATION_RUNTIME_ADVANCE', 'QUALIFICATION_DIRECT_REPLY',
        'QUALIFICATION_OFFER_GATE', 'QUALIFICATION_FINAL_BOOKING_GATE',
        'QUALIFICATION_CONFIRM_BOOKING']) {
        assert(nodes.has(name), `${flow}: ${name} is missing`);
        new AsyncFunction(nodes.get(name).parameters.jsCode);
    }
    assert(nodes.get('Resolve Business').parameters.query.includes('qualification_runtime_shared_secret'));
    assert(nodes.get('Resolve Business').parameters.query.includes('qualification_runtime_rollouts'));
    assert(nodes.get('Resolve Business').parameters.query.includes('as emoji_mode'));
    assert(nodes.get('Resolve Business').parameters.query.includes('can_run_organization_automation'));
    assert(nodes.get('Resolve Business').parameters.query.includes('as billing_automation_allowed'));
    assert(nodes.has('BILLING_AUTOMATION_ALLOWED'));
    assert(nodes.has('SUBSCRIPTION_AUTOMATION_BLOCKED'));
    assert.deepEqual(outgoing('BUSINESS_RESOLVED_GATE'), ['BILLING_AUTOMATION_ALLOWED', 'UNRESOLVED_INCOMING?']);
    assert.deepEqual(outgoing('BILLING_AUTOMATION_ALLOWED'), [
        'VERIFY_CHATWOOT_SIGNATURE',
        'SUBSCRIPTION_AUTOMATION_BLOCKED',
    ]);
    assert.deepEqual(outgoing('SUBSCRIPTION_AUTOMATION_BLOCKED'), []);
    assert.match(nodes.get('SUBSCRIPTION_AUTOMATION_BLOCKED').parameters.jsCode, /subscription_suspended/);
    new AsyncFunction(nodes.get('SUBSCRIPTION_AUTOMATION_BLOCKED').parameters.jsCode);
    assert(nodes.get('Variables').parameters.assignments.assignments.some((item) =>
        item.name === 'bot_runtime_secret'));
    assert(nodes.get('Variables').parameters.assignments.assignments.some((item) =>
        item.name === 'qualification_stage'));
    assert(nodes.get('Variables').parameters.assignments.assignments.some((item) =>
        item.name === 'emoji_mode'));
    assert(nodes.get('QUALIFICATION_RUNTIME_ADVANCE').parameters.jsCode.includes('desea|'));
    assert(!nodes.get('BOT_PARSE_RESPONSE').parameters.jsCode.includes(
        'Antes de ofrecer horarios, necesito completar las preguntas y datos pendientes.'));
    assert(nodes.get('QUALIFICATION_RUNTIME_ADVANCE').parameters.jsCode.includes("qualification_stage || 'off'"));
    const runtimeAdvanceCode = nodes.get('QUALIFICATION_RUNTIME_ADVANCE').parameters.jsCode;
    const directReplyCode = nodes.get('QUALIFICATION_DIRECT_REPLY').parameters.jsCode;
    const buildRequestCode = nodes.get('BOT_BUILD_REQUEST').parameters.jsCode;
    const parseResponseCode = nodes.get('BOT_PARSE_RESPONSE').parameters.jsCode;
    assert(runtimeAdvanceCode.includes("action: 'advance'"),
        `${flow}: every turn must be delegated to qualification-runtime-api`);
    assert(runtimeAdvanceCode.includes("'ask_field'"),
        `${flow}: ask_field must remain a deterministic n8n action`);
    assert(!runtimeAdvanceCode.includes('cotiz|agend|reserv|asesor'),
        `${flow}: starting qualification must not hardcode one business vocabulary`);
    assert(buildRequestCode.includes('RUNTIME_TREE_BOUNDARY_2026_10_23'));
    assert(buildRequestCode.includes('withoutRuntimeOwnedTree'));
    assert(buildRequestCode.includes('const stableSystem = modelPrompt + identityRule;'));
    assert(!buildRequestCode.includes('const stableSystem = String(compiledPrompt) + identityRule;'));
    assert(buildRequestCode.includes('El runtime es el dueño exclusivo de las preguntas filtro'));
    assert(parseResponseCode.includes('Antes de P1 el modelo solo informa'));
    assert(parseResponseCode.includes('CONVERSATION_CONTINUITY_INVARIANT_2026_10_23'));
    assert(parseResponseCode.includes("const conversationalTurn = runtime.stage === 'enforce' || runtime.stage === 'off'"));
    assert(buildRequestCode.includes('CONTINUITY_PROMPT_2026_10_23'));
    assert(parseResponseCode.includes('¿Desea que avancemos para coordinar una '));
    assert(directReplyCode.includes("r.prompt || r.field?.question")
        || directReplyCode.includes("r.field?.question"),
    `${flow}: n8n must ask the exact lead field selected by the runtime`);
    for (const gateName of ['QUALIFICATION_OFFER_GATE', 'QUALIFICATION_FINAL_BOOKING_GATE']) {
        const gateCode = nodes.get(gateName).parameters.jsCode;
        assert(gateCode.includes("action: 'authorize_booking'"),
            `${flow}: ${gateName} must reauthorize against the conditional-field runtime`);
    }
    assert(nodes.get('BOT_BUILD_REQUEST').parameters.jsCode.includes('knownFieldsLine'),
        `${flow}: already captured fields must reach the model without being requested again`);
    // QA por el chat, 2026-11-05: con los datos opcionales omitidos, el modelo igual decía «aún necesito».
    assert.match(nodes.get('BOT_BUILD_REQUEST').parameters.jsCode, /No uses PLANTILLA_DATOS_INCOMPLETOS ni PLANTILLA_DATOS_REUNION_INCOMPLETOS/,
        `${flow}: with the data complete, the model must not use the missing-data templates`);
    assert(!workflow.nodes.some((node) => node.parameters?.jsCode?.includes('$env.BOT_RUNTIME_SECRET')));
    assert.deepEqual(outgoing('QUALIFYING_ENFORCE_GATE'), ['QUALIFICATION_RUNTIME_ADVANCE']);
    assert.deepEqual(incoming('BOT_BUILD_REQUEST'), ['QUALIFICATION_OFFER_GATE']);
    assert.deepEqual(outgoing('QUALIFICATION_DIRECT_REPLY'), ['QUALIFICATION_HANDOFF_EMAIL']);
    assert(incoming('BOT_SAVE_MEMORY').includes('QUALIFICATION_HANDOFF_EMAIL'));
    new AsyncFunction(nodes.get('QUALIFICATION_HANDOFF_EMAIL').parameters.jsCode);
    assert(nodes.get('QUALIFICATION_HANDOFF_EMAIL').parameters.jsCode.includes('reply.notifyHuman !== true'));
    assert(nodes.get('QUALIFICATION_HANDOFF_EMAIL').parameters.jsCode.includes('qualification-handoff-dispatcher'));
    assert(nodes.get('QUALIFICATION_HANDOFF_EMAIL').parameters.jsCode.includes('queued for retry'));
    assert(incoming('create new appointment').every((name) => name.endsWith('_IF')),
        `${flow}: every appointment insert must pass a final gate`);
    assert(outgoing('create new appointment').includes('QUALIFICATION_CONFIRM_BOOKING'));
    assert.deepEqual(workflow.connections['create new appointment'].main[0].map((edge) => edge.node),
        ['QUALIFICATION_CONFIRM_BOOKING']);
    assert(!nodes.get('QUALIFICATION_DIRECT_REPLY').parameters.jsCode.includes("'/assignments'"),
        `${flow}: handoff must not depend on a Chatwoot team`);
    assert(nodes.get('QUALIFICATION_DIRECT_REPLY').parameters.jsCode.includes("map((label) => '• ' + label)"),
        `${flow}: qualification options must be shown as bullets`);
    assert(!nodes.get('QUALIFICATION_DIRECT_REPLY').parameters.jsCode.includes("(index + 1) + '. '"),
        `${flow}: qualification reply must not number options`);
    const reply = await new AsyncFunction('$input', '$', nodes.get('QUALIFICATION_DIRECT_REPLY').parameters.jsCode)({
        first: () => ({ json: { action: 'ask', question: { text: '¿Qué te gustaría proteger?',
            options: ['Salud', 'Vehículo', 'Hogar'] } } }),
    }, () => ({ first: () => ({ json: { organization_name: 'Prodeseg Test' } }) }));
    assert.match(reply[0].json.output, /• Salud\n• Vehículo\n• Hogar/);
    assert.doesNotMatch(reply[0].json.output, /^\d+\./m);
    const chunkCode = nodes.get('RESPONSE_CHUNKER_FINAL').parameters.jsCode;
    for (const [mode, raw, shouldHaveEmoji] of [
        ['moderate', '¿En qué ciudad te encuentras?', true],
        ['none', 'Hola ✨', false],
        ['commercial_only', 'Hola, ¿cómo estás?', true],
        ['commercial_only', '¿En qué ciudad te encuentras? 📍', false],
    ]) {
        const item = { output: raw };
        const chunks = await new AsyncFunction('$json', '$', '$input', chunkCode)(item,
            () => ({ first: () => ({ json: { emoji_mode: mode } }) }),
            { first: () => ({ json: item }) });
        const parts = Object.values(chunks[0].json).filter(Boolean);
        assert(parts.length > 0, `${flow}/${mode}: must send a message`);
        for (const part of parts) {
            assert.equal(/\p{Extended_Pictographic}/u.test(part), shouldHaveEmoji,
                `${flow}/${mode}: unexpected emoji policy in ${part}`);
        }
    }
    if (flow === 'citas') {
        assert.deepEqual(incoming('PAYMENT_GATE'), ['QUALIFICATION_PREPAY_GATE_IF']);
        assert(outgoing('QUALIFICATION_CONFIRM_BOOKING').includes('Appointment Email'));
    } else {
        assert.deepEqual(incoming('Create an event'), ['QUALIFICATION_FINAL_BOOKING_GATE_IF']);
        assert.deepEqual(outgoing('Create an event'), ['TRIAL_PERSIST_GATE']);
        assert(outgoing('QUALIFICATION_CONFIRM_BOOKING').includes('Meeting Email'));
        assert.deepEqual(outgoing('retrieve values ​​from custom attributes'), []);
        assert.equal(nodes.get('create new appointment').onError, 'continueErrorOutput');
        assert.deepEqual(workflow.connections['create new appointment'].main[1].map((edge) => edge.node),
            ['QUALIFICATION_ROLLBACK_EVENT']);
        new AsyncFunction(nodes.get('QUALIFICATION_ROLLBACK_EVENT').parameters.jsCode);
        new AsyncFunction(nodes.get('QUALIFICATION_BOOKING_INSERT_FAILURE').parameters.jsCode);
    }
    console.log(`ok - ${flow}: qualification engine and all booking side effects are gated`);
}
