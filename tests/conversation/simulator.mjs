// Simulador conversacional: corre el código REAL (motor de calificación, política de turnos y
// los nodos de n8n que redactan la respuesta) contra el árbol publicado de cada negocio, sin base
// de datos y sin modelo. Sirve para que un cambio pensado para un negocio se pruebe contra todos,
// gratis, dentro de `npm run check`. Reglas en docs/qa/CONTRATO_CONVERSACIONAL.md.
//
// `send()` sigue el mismo orden que la acción `advance` de qualification-runtime-api. Lo que no
// simula: la captura temprana del nombre, el paso de datos y la reserva, que dependen de la base.
// Eso lo cubre la batería en vivo (docs/qa/BATERIA_CONVERSACIONAL.md).
import { readFileSync, readdirSync } from 'node:fs';
import createJiti from 'jiti';

const jiti = createJiti(import.meta.url);
const shared = (name) => jiti(`../../supabase/functions/_shared/${name}.ts`);
const engine = shared('qualifying-runtime');
const policy = shared('qualification-turn-policy');
const intent = shared('qualification-intent');
const visitor = shared('visitor-message');
const { leadFieldConditionMatches } = shared('lead-field-conditions');

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

const dir = new URL('./fixtures/', import.meta.url);
const readFixtures = (folder) => readdirSync(new URL(`${folder}/`, dir))
    .filter((file) => file.endsWith('.json'))
    .map((file) => ({ slug: `${folder}/${file.replace(/\.json$/, '')}`, ...JSON.parse(readFileSync(new URL(`${folder}/${file}`, dir), 'utf8')) }));

/** Árboles publicados de los negocios reales + arquetipos que hoy ningún negocio usa. */
export const loadFixtures = () => [...readFixtures('real'), ...readFixtures('synthetic')];
export const loadFixture = (slug) => {
    const fixture = loadFixtures().find((item) => item.slug === slug);
    if (!fixture) throw new Error(`Fixture desconocida: ${slug}`);
    return fixture;
};

export const FLOWS = ['citas', 'reuniones'];
const workflows = new Map();
const nodeCode = (flow, name) => {
    if (!workflows.has(flow)) {
        workflows.set(flow, JSON.parse(readFileSync(new URL(`../../n8n/workflows/${flow}.json`, import.meta.url), 'utf8')));
    }
    return workflows.get(flow).nodes.find((node) => node.name === name).parameters.jsCode;
};
const directActions = (flow) => {
    const code = nodeCode(flow, 'QUALIFICATION_RUNTIME_ADVANCE');
    return JSON.parse(code.match(/const directActions = (\[[^\]]*\]);/)[1].replace(/'/g, '"'));
};

/** Modelos de prueba. El adversario siempre elige una opción con la máxima confianza. */
export const models = {
    none: () => { throw new Error('Este turno no debería llegar al modelo.'); },
    unavailable: async () => null,
    adversarial: (pick = 'first') => async (input) => ({
        intent: 'answer',
        keys: [pick === 'first' ? input.options[0]?.key : input.options[input.options.length - 1]?.key],
        confidence: 'high',
    }),
    undecided: async () => ({ intent: 'answer', keys: [], confidence: 'low' }),
};

const question = (tree, nodeKey) => tree.questions.find((item) => item.nodeKey === nodeKey) ?? null;
const present = (item) => item
    ? { nodeKey: item.nodeKey, text: item.question, options: item.options.map((option) => option.label), answerKind: item.answerKind }
    : null;

const reply = async (flow, runtime, message, business) => (await new AsyncFunction('$input', '$', nodeCode(flow, 'QUALIFICATION_DIRECT_REPLY'))(
    { first: () => ({ json: runtime }) },
    (name) => ({
        first: () => ({ json: ({
            Variables: { organization_name: business },
            'Message & Date': { message },
            RENDER_PROMPT_FROM_DB: { compiled_prompt: '' },
        })[name] ?? {} }),
        all: () => [],
    }),
))[0].json.output;

export const createConversation = ({ fixture, flow = 'reuniones', model = models.none }) => {
    const tree = fixture.tree;
    const business = fixture.business ?? 'Negocio de prueba';
    const request = { status: 'active', state: null, turns: [] };
    let firstContact = true;
    let offerPending = false;
    let modelCalls = 0;
    const askModel = async (input) => { modelCalls += 1; return model(input); };
    const commit = (state, action, keys = []) => {
        const before = request.state?.nodeKey ?? null;
        request.state = state;
        request.status = state?.status ?? (action === 'bypass' ? 'bypass' : 'active');
        request.turns.push({ action, before, after: state?.nodeKey ?? null, keys });
    };
    const dataStep = () => ({
        status: request.status,
        action: 'ask_field',
        transition: true,
        fields: (fixture.leadFields ?? []).filter((field) => field.enabled === true
            && leadFieldConditionMatches(field, request.state?.captures, request.state?.path))
            .map((field) => (field.fieldKey === 'custom' ? field.customKey : field.fieldKey)),
    });
    const respond = (decision, turn, routeChangedTo) => {
        commit(decision.state, decision.action, decision.selectedOptionKeys);
        if (decision.action === 'qualified' || decision.action === 'bypass') {
            return { ...dataStep(), transition: !routeChangedTo, routeChangedTo };
        }
        return {
            action: decision.action,
            status: decision.state?.status ?? 'active',
            noted: decision.noted === true,
            question: present(decision.question),
            handoffReason: decision.action === 'handoff' ? decision.state?.handoffReason : undefined,
            routeChangedTo,
            messageKind: decision.messageKind,
            turn,
        };
    };

    const fieldsPending = () => dataStep().fields.length > 0;
    // Mismo orden que la acción `advance` del runtime.
    const advance = async (message, firstKind) => {
        const globalIntent = intent.classifyGlobalConversationIntent(message);
        const kind = visitor.classifyVisitorMessage(message);
        const offerStood = offerPending;
        const acceptedOffer = offerStood && intent.acceptsHumanHandoff(message);
        const humanRequested = policy.asksForPerson({ tree, state: request.state, message }) || acceptedOffer;
        const dataStage = request.status === 'qualified' || request.status === 'bypass';
        const doubtOnQuestion = request.status === 'active' && request.state?.nodeKey
            && (intent.looksLikeConfusion(message) || !intent.standsAloneAsDoubt(message));
        if (globalIntent === 'human_doubt' && !doubtOnQuestion) {
            if (request.status === 'handoff') return { status: 'handoff', action: 'answer_catalog' };
            offerPending = true;
            return { status: request.status, action: 'offer_handoff', reason: intent.isComplaint(message) ? 'complaint' : 'doubt' };
        }
        if (offerStood && (/^(no|no gracias|no quiero|mejor no|ahora no|prefiero seguir|sigamos)$/i.test(message.trim())
            || kind === 'declines_person')) {
            offerPending = false;
            return { status: request.status, action: 'offer_declined', question: present(question(tree, request.state?.nodeKey)) };
        }
        offerPending = false;
        if (!humanRequested && (kind === 'no_interest' || kind === 'postpone' || kind === 'manage_booking')) {
            const awaiting = request.status === 'active' ? (request.state?.nodeKey ? 'question' : 'none')
                : dataStage ? (fieldsPending() ? 'field' : 'booking') : 'none';
            const plan = policy.planVisitorTurn({ tree, state: request.state, message, awaiting });
            if (plan?.kind === 'manage_booking') {
                if (awaiting !== 'booking') {
                    return { status: request.status, action: 'no_booking_to_manage', question: present(question(tree, request.state?.nodeKey)) };
                }
            } else if (plan) {
                if (request.state || request.status === 'active') commit(request.state, plan.kind);
                return { status: request.status, action: plan.kind };
            }
        }
        if (request.status === 'handoff') {
            const lastHandoff = [...request.turns].reverse().find((turn) => turn.action === 'handoff');
            const plan = policy.planHandoffReentry({ tree, state: request.state, message, stuckNodeKey: lastHandoff?.before ?? null });
            if (plan.kind === 'unreachable') return { status: 'handoff', action: 'booking_unreachable' };
            if (plan.kind === 'reopen' && !plan.decision) {
                commit(plan.state, 'resume');
                return { status: 'active', action: 'offer_declined', reason: plan.reason, question: present(question(tree, plan.state.nodeKey)) };
            }
            if (plan.kind === 'reopen') return respond(plan.decision, plan.turn);
            return { status: 'handoff', action: globalIntent === 'human_request' ? 'handoff_pending' : 'answer_catalog' };
        }
        if (request.status === 'active' && request.state?.nodeKey && intent.looksLikeConfusion(message)) {
            return { status: 'active', action: 'explain_question', question: present(question(tree, request.state.nodeKey)) };
        }
        if (humanRequested) {
            const turn = { text: message, intent: 'human_request' };
            return respond(engine.advanceQualifyingTurn(tree, request.state, turn), turn);
        }
        const routeChange = policy.planRouteChange({ tree, state: request.state, message });
        if (routeChange) return respond(routeChange.decision, routeChange.turn, routeChange.label);
        if (dataStage) {
            const fillerKind = fieldsPending() ? policy.fieldFillerKind({ message, customField: false }) : null;
            if (fillerKind) return { ...dataStep(), transition: false, messageKind: fillerKind };
            if (intent.looksLikeInformationRequest(message) || kind === 'objection') {
                return { status: request.status, action: 'answer_catalog', fields: dataStep().fields };
            }
            return dataStep();
        }
        const opensWithGreeting = request.state === null && request.status === 'active'
            && (firstContact ? firstKind === 'greeting' : globalIntent === 'greeting');
        if (opensWithGreeting) {
            if (request.turns.length) return { action: 'welcome_repeat' };
            commit(null, 'welcome');
            return { action: 'welcome' };
        }
        let turn = await policy.interpretQualifyingMessage({ tree, state: request.state, message, askModel });
        if (firstKind === 'booking' && turn.intent === 'information') turn = { text: message, intent: 'advance' };
        if (request.state === null && request.status === 'active') {
            if (turn.intent === 'information') {
                const start = engine.advanceQualifyingTurn(tree, null, { text: '', intent: 'advance' });
                commit(start.state, 'answer_catalog');
                return { action: firstKind === 'about' ? 'welcome_answer' : 'answer_catalog', status: start.state?.status,
                    question: start.action === 'ask' ? present(start.question) : null };
            }
        }
        return respond(engine.advanceQualifyingTurn(tree, request.state, turn), turn);
    };

    return {
        request,
        get modelCalls() { return modelCalls; },
        send: async (raw) => {
            const message = intent.withoutChannelCommand(raw) || String(raw).trim();
            const firstKind = firstContact ? intent.classifyFirstMessage(raw) : null;
            const runtime = await advance(message, firstKind);
            const direct = directActions(flow).includes(runtime.action);
            // Un dato pendiente o una consulta los redacta el modelo: aquí no se redactan.
            const text = direct ? await reply(flow, { ...runtime, firstContact, firstKind }, message, business) : null;
            firstContact = false;
            return { ...runtime, direct, text, nodeKey: request.state?.nodeKey ?? null,
                path: request.state?.path ?? [], captures: request.state?.captures ?? {} };
        },
    };
};

/** Todas las rutas raíz → final de un árbol, siguiendo las mismas flechas que el motor. */
export const enumerateRoutes = (tree) => {
    const root = tree.questions.find((item) => item.isRoot);
    if (!root) return [];
    const routes = [];
    const walk = (node, steps, seen) => {
        if (node.answerKind === 'free_text') {
            const step = { node, answer: null };
            const next = node.nextQuestionKey ? question(tree, node.nextQuestionKey) : null;
            if (next && !seen.has(next.nodeKey)) walk(next, [...steps, step], new Set([...seen, next.nodeKey]));
            else routes.push({ steps: [...steps, step], end: node.completionOutcome ?? 'handoff' });
            return;
        }
        for (const option of node.options) {
            const step = { node, answer: option };
            const next = option.outcome === 'continue' && option.nextQuestionKey ? question(tree, option.nextQuestionKey) : null;
            if (next && !seen.has(next.nodeKey)) walk(next, [...steps, step], new Set([...seen, next.nodeKey]));
            else routes.push({ steps: [...steps, step], end: next || option.outcome === 'continue' ? 'handoff' : option.outcome });
        }
    };
    walk(root, [], new Set([root.nodeKey]));
    return routes;
};

export const expectedStatus = (end) => (end === 'qualify' ? 'qualified' : end === 'disqualify' ? 'disqualified' : 'handoff');

const orderedOptions = (node) => [...node.options].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
const plain = (value) => value.normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Formas de responder a una opción: su texto, su número y su texto con un error de escritura. */
export const answerStyles = {
    label: (node, option) => option.label,
    number: (node, option) => String(orderedOptions(node).findIndex((item) => item.optionKey === option.optionKey) + 1),
    typo: (node, option) => {
        // Una opción redactada como negación solo se elige con su texto exacto, a propósito.
        if (/^(?:no|ninguno|ninguna)\b/i.test(plain(option.label))) return null;
        const word = plain(option.label).split(/[^A-Za-z]+/).filter((item) => item.length >= 6)
            .sort((a, b) => b.length - a.length)[0];
        if (!word) return null;
        const at = Math.floor(word.length / 2);
        return plain(option.label).replace(word, `${word.slice(0, at)}${word[at + 1]}${word[at]}${word.slice(at + 2)}`);
    },
};
