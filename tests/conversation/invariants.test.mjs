// Reglas que TODO negocio debe cumplir, generadas de su propia configuración: nada de esto nombra
// un producto ni un sector. Una regla que se rompe en un negocio que no era el que se estaba
// arreglando es exactamente lo que este archivo existe para detectar.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import createJiti from 'jiti';
import { FLOWS, answerStyles, createConversation, enumerateRoutes, expectedStatus, loadFixtures, models } from './simulator.mjs';

const { canReachBooking, inferOptionToward, matchMentionedOptionKey } = createJiti(import.meta.url)('../../supabase/functions/_shared/qualifying-runtime.ts');
const fixtures = loadFixtures();
const withTree = fixtures.filter((fixture) => fixture.tree.config.enabled && fixture.tree.questions.length);
const FREE_ANSWER = 'Una respuesta libre de prueba';
const START = 'Quiero empezar con esto';

// Recorre una ruta respondiendo cada pregunta; devuelve lo último que contestó el motor.
const drive = async (conversation, route, style, onAsked = () => {}) => {
    let last = await conversation.send(START);
    for (const [index, step] of route.steps.entries()) {
        assert.equal(last.nodeKey, step.node.nodeKey, `esperaba la pregunta ${step.node.nodeKey} en el paso ${index + 1}`);
        onAsked(step.node.nodeKey, last);
        last = await conversation.send(step.answer ? style(step.node, step.answer) : FREE_ANSWER);
    }
    return last;
};
// Lleva de nuevo una conversación reabierta hasta la misma derivación.
const repeatRoute = async (conversation, route) => {
    for (const step of route.steps) {
        if (conversation.request.status !== 'active') return;
        if (conversation.request.state?.nodeKey !== step.node.nodeKey) continue;
        await conversation.send(step.answer ? step.answer.label : FREE_ANSWER);
    }
};
const startsOpen = (fixture) => fixture.tree.questions.find((item) => item.isRoot)?.answerKind === 'free_text';

for (const flow of FLOWS) {
    for (const fixture of withTree) {
        const routes = enumerateRoutes(fixture.tree);
        const name = `${flow} · ${fixture.slug}`;
        const root = fixture.tree.questions.find((item) => item.isRoot);
        // Estas reglas hablan de elegir opciones: con una raíz abierta cualquier texto es la respuesta.
        const optionRootTest = startsOpen(fixture) ? test.skip : test;

        optionRootTest(`${name}: cada ruta llega a su destino por texto, número y error de escritura`, async () => {
            assert(routes.length > 0);
            for (const route of routes) {
                for (const [styleName, style] of Object.entries(answerStyles)) {
                    if (!route.steps.every((step) => !step.answer || style(step.node, step.answer))) continue;
                    const conversation = createConversation({ fixture, flow, model: models.unavailable });
                    const last = await drive(conversation, route, style);
                    const routeName = route.steps.map((step) => step.answer?.label ?? FREE_ANSWER).join(' → ');
                    assert.equal(conversation.request.status, expectedStatus(route.end), `${styleName}: ${routeName}`);
                    if (route.end === 'qualify') assert.equal(last.action, 'ask_field', routeName);
                }
            }
        });

        // «Pedir los datos en varios mensajes»: repartir nunca agrega, quita ni repite un dato, y ninguna tanda pasa de 5.
        optionRootTest(`${name}: con «varios mensajes», las tandas piden lo mismo que un solo mensaje`, async () => {
            const split = { ...fixture, tree: { ...fixture.tree, config: { ...fixture.tree.config, splitLeadRequest: true } } };
            for (const route of routes.filter((item) => item.end === 'qualify')) {
                const routeName = route.steps.map((step) => step.answer?.label ?? FREE_ANSWER).join(' → ');
                const whole = await drive(createConversation({ fixture, flow, model: models.unavailable }), route, answerStyles.label);
                const conversation = createConversation({ fixture: split, flow, model: models.unavailable });
                const first = await drive(conversation, route, answerStyles.label);
                assert.equal(first.action, 'ask_field', routeName);
                for (const key of first.fields) conversation.values.set(key, 'dato');
                // Tanda a tanda hasta que no quede nada: ninguna pasa de 5 y juntas piden lo mismo que un solo mensaje.
                const asked = [...first.fields];
                assert.ok(first.fields.length <= 5, `${routeName}: la primera tanda tiene ${first.fields.length} datos`);
                let step = first;
                for (let guard = 0; guard < 10 && step.remainingFields?.length > step.fields.length; guard += 1) {
                    for (const key of step.fields) conversation.values.set(key, 'dato');
                    step = await conversation.send('¿qué más necesitan?');
                    assert.ok(step.fields.length <= 5, `${routeName}: una tanda tiene ${step.fields.length} datos`);
                    asked.push(...step.fields);
                }
                for (const key of step.fields) conversation.values.set(key, 'dato');
                assert.deepEqual([...asked].sort(), [...whole.fields].sort(), routeName);
                assert.equal(new Set(asked).size, asked.length, `${routeName}: ningún dato se pide dos veces`);
            }
        });

        optionRootTest(`${name}: ninguna pregunta se hace dos veces en un recorrido normal`, async () => {
            for (const route of routes) {
                const asked = [];
                const conversation = createConversation({ fixture, flow, model: models.unavailable });
                await drive(conversation, route, answerStyles.label, (nodeKey) => asked.push(nodeKey));
                assert.equal(new Set(asked).size, asked.length, `repitió: ${asked.join(' → ')}`);
            }
        });

        const qualifyingRoutes = routes.filter((route) => route.end === 'qualify');
        const WISH = /\b(?:quiero|quisiera|busco|necesito|prefiero|mejor|interesa)\b/i;

        optionRootTest(`${name}: cambiar de idea durante los datos lleva a la opción nombrada, sin restos de la rama anterior`, async () => {
            for (const route of qualifyingRoutes) {
                for (const step of route.steps.filter((item) => item.answer && item.node.answerKind === 'single_choice')) {
                    const others = step.node.options.filter((option) => option.optionKey !== step.answer.optionKey
                        && matchMentionedOptionKey(step.node, option.label) === option.optionKey);
                    for (const other of others) {
                        const conversation = createConversation({ fixture, flow, model: models.unavailable });
                        await drive(conversation, route, answerStyles.label);
                        assert.equal(conversation.request.status, 'qualified');
                        const after = await conversation.send(`mejor ${other.label}`);
                        const label = `${step.node.nodeKey}: ${step.answer.label} → ${other.label}`;
                        // Una respuesta puede traer varias líneas: se nombra por la primera.
                        assert.equal(after.routeChangedTo, other.label.split('\n')[0], label);
                        const changed = after.path.find((item) => item.nodeKey === step.node.nodeKey);
                        assert.deepEqual(changed?.optionKeys, [other.optionKey], label);
                        if (step.answer.captureVariable && step.answer.captureValue && step.answer.captureValue !== other.captureValue) {
                            assert.notEqual(after.captures[step.answer.captureVariable], step.answer.captureValue, `quedó la captura anterior: ${label}`);
                        }
                    }
                }
            }
        });

        optionRootTest(`${name}: dar un dato o preguntar por otra opción nunca cambia la ruta`, async () => {
            const values = ['Ana Pérez', '0991234567', 'ana@correo.com', 'Quito', '1712345678', '30', 'no tengo'];
            for (const route of qualifyingRoutes) {
                const labels = route.steps.flatMap((step) => (step.node.options ?? []).map((option) => option.label));
                const messages = [...values, ...labels.filter((label) => !WISH.test(label)), ...labels.map((label) => `¿Qué incluye ${label}?`)];
                for (const message of messages) {
                    const conversation = createConversation({ fixture, flow, model: models.unavailable });
                    await drive(conversation, route, answerStyles.label);
                    const before = JSON.stringify(conversation.request.state.path);
                    const after = await conversation.send(message);
                    assert.equal(after.routeChangedTo, undefined, message);
                    assert.equal(JSON.stringify(conversation.request.state.path), before, message);
                }
            }
        });

        optionRootTest(`${name}: pedir una persona durante los datos deriva, y pedir agendar vuelve a los datos`, async () => {
            for (const route of qualifyingRoutes) {
                const conversation = createConversation({ fixture, flow, model: models.unavailable });
                await drive(conversation, route, answerStyles.label);
                const before = JSON.stringify(conversation.request.state.path);
                const person = await conversation.send('quiero hablar con una persona');
                assert.equal(conversation.request.status, 'handoff');
                assert.equal(person.handoffReason, 'human_request');
                const back = await conversation.send('quiero agendar una cita');
                assert.equal(conversation.request.status, 'qualified');
                assert.equal(back.action, 'ask_field', 'no repite ninguna pregunta');
                assert.equal(JSON.stringify(conversation.request.state.path), before);
            }
        });

        optionRootTest(`${name}: cambiar de idea tiene tope y nunca entra en bucle`, async () => {
            for (const route of qualifyingRoutes) {
                const step = route.steps.find((item) => item.answer && item.node.answerKind === 'single_choice'
                    && item.node.options.some((option) => option.optionKey !== item.answer.optionKey
                        && matchMentionedOptionKey(item.node, option.label) === option.optionKey));
                if (!step) continue;
                const conversation = createConversation({ fixture, flow, model: models.unavailable });
                await drive(conversation, route, answerStyles.label);
                let changes = 0;
                for (let attempt = 0; attempt < 6 && conversation.request.status === 'qualified'; attempt += 1) {
                    const current = conversation.request.state.path.find((item) => item.nodeKey === step.node.nodeKey)?.optionKeys[0];
                    const other = step.node.options.find((option) => option.optionKey !== current
                        && matchMentionedOptionKey(step.node, option.label) === option.optionKey);
                    if (!other) break;
                    if ((await conversation.send(`mejor ${other.label}`)).routeChangedTo) changes += 1;
                    if (conversation.request.status === 'active') break;
                }
                assert(changes <= 2, `cambió ${changes} veces`);
            }
        });

        optionRootTest(`${name}: al preguntar se muestran el texto y todas las opciones`, async () => {
            const conversation = createConversation({ fixture, flow, model: models.undecided });
            await conversation.send('hola');
            const shown = await conversation.send(START);
            assert.equal(shown.action, 'ask');
            const folded = (value) => value.toLowerCase();
            for (const option of root.options) assert(folded(shown.text).includes(folded(option.label)), option.label);
            assert.doesNotMatch(shown.text, /undefined|null/);
        });

        test(`${name}: un modelo que siempre elige mal no puede mover una pregunta sin mostrar`, async () => {
            for (const pick of ['first', 'last']) {
                for (const phrase of ['Algo que ustedes no ofrecen para nada', 'Recibir notificaciones por correo electrónico', 'Busco información general']) {
                    const conversation = createConversation({ fixture, flow, model: models.adversarial(pick) });
                    const after = await conversation.send(phrase);
                    assert.deepEqual(after.path, [], `«${phrase}» consumió una opción sin que el cliente la viera`);
                    assert.equal(conversation.request.status, 'active');
                }
            }
        });

        optionRootTest(`${name}: un número no elige nada en una pregunta que nadie ha visto`, async () => {
            const conversation = createConversation({ fixture, flow, model: models.none });
            await conversation.send('hola');
            const after = await conversation.send('2');
            assert.deepEqual(after.path, []);
            assert.equal(conversation.request.status, 'active');
            assert.equal(after.nodeKey, root.nodeKey);
        });

        optionRootTest(`${name}: el número de una pregunta no se arrastra a la siguiente`, async () => {
            for (const route of routes.filter((item) => item.steps.length >= 2 && item.steps[0].answer)) {
                const conversation = createConversation({ fixture, flow, model: models.unavailable });
                await conversation.send(START);
                const after = await conversation.send(answerStyles.number(route.steps[0].node, route.steps[0].answer));
                assert.equal(after.nodeKey, route.steps[1].node.nodeKey);
                assert.equal(after.action, 'ask');
            }
        });

        optionRootTest(`${name}: una consulta no gasta intentos ni mueve la pregunta`, async () => {
            const conversation = createConversation({ fixture, flow, model: models.unavailable });
            await conversation.send(START);
            const before = conversation.request.state;
            assert.equal(before?.nodeKey, root.nodeKey);
            for (const consulta of ['¿Cuánto cuesta el servicio?', '¿Qué horario de atención tienen?']) {
                const after = await conversation.send(consulta);
                // Con sedes en las preguntas, el horario se responde sin modelo; el recorrido tampoco se mueve.
                const known = /horario/.test(consulta) && fixture.tree.questions.some((item) => item.options.some((option) => option.location));
                assert.equal(after.action, known ? 'location_info' : 'answer_catalog');
                assert.deepEqual(conversation.request.state, before);
            }
        });

        // SQL calificado v3 (docs/ajustes/DEFINICION_OPERATIVA_SQL_v3.0.md): lo produce responder una opción o la respuesta
        // libre que termina las preguntas; nunca «Si no responde ninguna opción clara», y nunca dos por solicitud.
        optionRootTest(`${name}: ninguna solicitud produce dos SQL y ninguna salida sin respuesta clara produce uno`, async () => {
            for (const route of routes) {
                const conversation = createConversation({ fixture, flow, model: models.unavailable });
                await drive(conversation, route, answerStyles.label);
                const routeName = route.steps.map((step) => step.answer?.label ?? FREE_ANSWER).join(' → ');
                const { exit } = conversation.request.state;
                assert.ok(exit, `${routeName}: la salida queda registrada`);
                assert.equal(exit.outcome, route.end === 'handoff_data' ? 'handoff' : route.end, routeName);
                const before = conversation.sqls.length;
                conversation.give('phone', '0990000000');
                conversation.give('full_name', 'Ana Pérez');
                await conversation.send('ese es mi número');
                assert.ok(conversation.sqls.length <= 1, routeName);
                assert.equal(conversation.sqls.length, route.end === 'disqualify' ? 0 : 1, routeName);
                if (route.end === 'handoff') assert.equal(before, 1, `${routeName}: sin pedir datos cuenta de inmediato`);
                if (route.end === 'qualify' || route.end === 'handoff_data') assert.equal(before, 0, `${routeName}: hasta el primer dato no cuenta`);
            }
            const lost = createConversation({ fixture, flow, model: models.undecided });
            await lost.send(START);
            for (const message of ['asdfgh', 'qwerty', 'zxcvbn']) await lost.send(message);
            lost.give('phone', '0990000000');
            if (lost.request.state?.exit) assert.equal(lost.request.state.exit.kind, 'fallback');
            assert.deepEqual(lost.sqls, [], 'sin una respuesta clara no hay SQL, aunque dé un dato');
        });

        optionRootTest(`${name}: no entender la pregunta la explica, sin gastar intentos`, async () => {
            const conversation = createConversation({ fixture, flow, model: models.unavailable });
            await conversation.send(START);
            const before = conversation.request.state;
            const after = await conversation.send('no entiendo');
            assert.equal(after.action, 'explain_question');
            assert.deepEqual(conversation.request.state, before);
        });

        optionRootTest(`${name}: pedir agendar nunca reabre una ruta muerta ni entra en bucle`, async () => {
            for (const route of routes.filter((item) => expectedStatus(item.end) === 'handoff')) {
                const conversation = createConversation({ fixture, flow, model: models.unavailable });
                await drive(conversation, route, answerStyles.label);
                assert.equal(conversation.request.status, 'handoff');
                const actions = [];
                for (let turn = 0; turn < 8; turn += 1) {
                    const after = await conversation.send('Quiero agendar una cita');
                    actions.push(after.action);
                    if (conversation.request.status === 'active') {
                        assert(canReachBooking(fixture.tree, after.nodeKey), `reabrió ${after.nodeKey}, que no llega a agenda`);
                        await repeatRoute(conversation, route);
                    }
                    if (conversation.request.status === 'qualified') break;
                }
                if (conversation.request.status === 'qualified') continue;
                const opens = actions.filter((action) => action !== 'booking_unreachable').length;
                assert(opens <= 2, `reabrió ${opens} veces: ${actions.join(', ')}`);
                assert.equal(actions[actions.length - 1], 'booking_unreachable', actions.join(', '));
            }
        });

        optionRootTest(`${name}: reabrir no deja capturas ni pasos de la rama abandonada`, async () => {
            for (const route of routes.filter((item) => expectedStatus(item.end) === 'handoff' && item.steps.length >= 2)) {
                const conversation = createConversation({ fixture, flow, model: models.unavailable });
                await drive(conversation, route, answerStyles.label);
                const after = await conversation.send('Quiero agendar una cita');
                if (conversation.request.status !== 'active') continue;
                assert(!after.path.some((step) => step.nodeKey === after.nodeKey), 'la pregunta reabierta no puede seguir en el recorrido');
                const visited = new Set(after.path.map((step) => step.nodeKey));
                for (const step of route.steps) {
                    if (visited.has(step.node.nodeKey) || !step.answer?.captureVariable) continue;
                    const stillOnPath = after.path.some((item) => fixture.tree.questions.find((q) => q.nodeKey === item.nodeKey)
                        ?.options.some((option) => item.optionKeys.includes(option.optionKey)
                            && option.captureVariable === step.answer.captureVariable));
                    if (!stillOnPath) assert.equal(after.captures[step.answer.captureVariable], undefined, step.answer.captureVariable);
                }
            }
        });

        optionRootTest(`${name}: nombrar una opción posterior va a su rama si solo una lleva ahí; si no, pregunta sin gastar intentos`, async () => {
            const later = routes.flatMap((route) => route.steps.slice(1))
                .find((step) => step.answer && matchMentionedOptionKey(step.node, step.answer.label) === step.answer.optionKey
                    && matchMentionedOptionKey(root, step.answer.label) === null);
            if (!later) return;
            const conversation = createConversation({ fixture, flow, model: models.adversarial('first') });
            await conversation.send(START);
            const after = await conversation.send(later.answer.label);
            // GO_STRAIGHT_TO_BRANCH_2026_12_10: lo que solo una rama tiene lleva directo a esa rama; lo que está en dos
            // se pregunta, sin gastar intentos y sin elegir por el cliente. Nunca lo decide el modelo.
            const branch = inferOptionToward(fixture.tree, root, later.answer.label);
            if (branch) {
                assert.equal(after.path[0]?.nodeKey, root.nodeKey);
                assert.deepEqual(after.path[0]?.optionKeys, [branch.optionKey]);
                assert.equal(after.path[0]?.source, 'inferred');
            } else {
                assert.equal(after.nodeKey, root.nodeKey);
                assert.equal(after.noted, true);
                assert.deepEqual(after.path, []);
            }
            assert.equal(conversation.request.state?.attempts ?? 0, 0);
            assert(!after.path.some((step) => step.source === 'model'), 'el modelo nunca elige una pregunta no vista');
        });

        optionRootTest(`${name}: una negación no se guarda como lo que el cliente quiere`, async () => {
            for (const step of routes.flatMap((route) => route.steps.slice(1)).filter((item) => item.answer)) {
                const conversation = createConversation({ fixture, flow, model: models.undecided });
                await conversation.send(START);
                await conversation.send(`No quiero ${step.answer.label}`);
                assert.deepEqual(conversation.request.state?.mentions ?? [], [], step.answer.label);
            }
        });

        optionRootTest(`${name}: al responder mal dos veces deriva, y pedir agendar lo retoma`, async () => {
            const conversation = createConversation({ fixture, flow, model: models.undecided });
            await conversation.send(START);
            await conversation.send('asdfgh');
            const handedOff = await conversation.send('qwerty');
            assert.equal(handedOff.action, 'handoff');
            assert.equal(handedOff.handoffReason, 'no_match');
            const resumed = await conversation.send('Quiero agendar una cita');
            if (canReachBooking(fixture.tree, root.nodeKey)) {
                assert.notEqual(conversation.request.status, 'handoff', 'pedir agendar debe retomar');
                if (resumed.action === 'offer_declined') assert.match(resumed.text, /agendar/i);
            } else {
                assert.equal(resumed.action, 'booking_unreachable');
                assert.doesNotMatch(resumed.text, /Ya le avisé/);
            }
        });
    }

    for (const fixture of fixtures.filter((item) => !item.tree.config.enabled || !item.tree.questions.length)) {
        test(`${flow} · ${fixture.slug}: sin preguntas filtro, agendar pasa directo a los datos`, async () => {
            const conversation = createConversation({ fixture, flow, model: models.none });
            const welcome = await conversation.send('hola');
            assert.equal(welcome.action, 'welcome');
            const after = await conversation.send('Quiero agendar una cita');
            assert.equal(conversation.request.status, 'bypass');
            assert.equal(after.action, 'ask_field');
        });

        test(`${flow} · ${fixture.slug}: sin preguntas filtro, pedir una persona durante los datos deriva y agendar lo retoma`, async () => {
            const conversation = createConversation({ fixture, flow, model: models.none });
            await conversation.send('Quiero agendar una cita');
            const person = await conversation.send('quiero hablar con una persona');
            assert.equal(conversation.request.status, 'handoff');
            assert.equal(person.handoffReason, 'human_request');
            const back = await conversation.send('Quiero agendar una cita');
            assert.equal(conversation.request.status, 'bypass');
            assert.equal(back.action, 'ask_field');
        });
    }
}

// Una sola etiqueta (2026-12-08, N8N_WORKFLOW.md §83). Cada turno del simulador pasa por el código real de
// PIPELINE_STAGE_MATCHER del flujo versionado y por la política que aplica apply_bot_labels, igual que en
// producción. Lo que deriva el árbol del negocio queda en gestion_humana; lo que pide el cliente, en tiene_dudas.
const { decideBotLabels, POLICY_LABELS } = createJiti(import.meta.url)('../../supabase/functions/_shared/label-policy.ts');
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const matcherOf = (flow) => JSON.parse(readFileSync(new URL(`../../n8n/workflows/${flow}.json`, import.meta.url), 'utf8'))
    .nodes.find((node) => node.name === 'PIPELINE_STAGE_MATCHER').parameters.jsCode;
const lookup = (values) => (name) => ({ first: () => ({ json: values[name] ?? {} }), all: () => [] });

const withLabels = (conversation, matcher) => {
    let labels = [];
    return {
        labels: () => labels,
        send: async (message) => {
            const turn = await conversation.send(message);
            const [item] = await new AsyncFunction('$input', '$json', '$', 'items', matcher)({}, {}, lookup({
                'Bring BRE bot version': { matcher_code: "return { pipeline_stage: 'solicita_informacion', matched_template: null };" },
                QUALIFICATION_RUNTIME_ADVANCE: { ...turn, stage: 'enforce' },
                Webhook: { body: { conversation: { labels } } },
            }), []);
            labels = decideBotLabels({ current: labels, intent: item.json.label_intent }).labels;
            assert.equal(labels.filter((label) => POLICY_LABELS.includes(label)).length, 1, `«${message}» dejó ${JSON.stringify(labels)}`);
            return turn;
        },
    };
};

for (const flow of FLOWS) {
    const matcher = matcherOf(flow);
    for (const fixture of withTree) {
        const name = `${flow} · ${fixture.slug}`;
        const routes = enumerateRoutes(fixture.tree);
        const optionRootTest = startsOpen(fixture) ? test.skip : test;

        optionRootTest(`${name}: una sola etiqueta en cada turno, y lo que deriva el árbol queda en gestion_humana`, async () => {
            for (const route of routes) {
                const routeName = route.steps.map((step) => step.answer?.label ?? FREE_ANSWER).join(' → ');
                const chat = withLabels(createConversation({ fixture, flow, model: models.unavailable }), matcher);
                let last = await chat.send(START);
                for (const step of route.steps) last = await chat.send(step.answer ? answerStyles.label(step.node, step.answer) : FREE_ANSWER);
                const expected = route.end === 'qualify' ? 'interesado'
                    : route.end === 'disqualify' ? 'desinteresado'
                    : last.handoffAfterData && last.action === 'ask_field' ? 'solicita_informacion'
                    : 'gestion_humana';
                assert.deepEqual(chat.labels(), [expected], routeName);
                if (expected !== 'gestion_humana') continue;
                await chat.send('quiero hablar con una persona');
                assert.deepEqual(chat.labels(), ['gestion_humana'], `${routeName}: ya está con el equipo, la bandeja no cambia`);
            }
        });

        optionRootTest(`${name}: pedir una persona después de calificar deja tiene_dudas, sin interesado`, async () => {
            for (const route of routes.filter((item) => item.end === 'qualify')) {
                const chat = withLabels(createConversation({ fixture, flow, model: models.unavailable }), matcher);
                await chat.send(START);
                for (const step of route.steps) await chat.send(step.answer ? answerStyles.label(step.node, step.answer) : FREE_ANSWER);
                const person = await chat.send('quiero hablar con una persona');
                assert.equal(person.handoffReason, 'human_request');
                assert.deepEqual(chat.labels(), ['tiene_dudas'], route.steps.map((step) => step.answer?.label ?? FREE_ANSWER).join(' → '));
            }
        });
    }
}
