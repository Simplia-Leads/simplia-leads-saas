// Simulador conversacional: corre el código REAL (motor de calificación, política de turnos y
// los nodos de n8n que redactan la respuesta) contra el árbol publicado de cada negocio, sin base
// de datos y sin modelo. Sirve para que un cambio pensado para un negocio se pruebe contra todos,
// gratis, dentro de `npm run check`. Reglas en docs/qa/CONTRATO_CONVERSACIONAL.md.
//
// `send()` sigue el mismo orden que la acción `advance` de qualification-runtime-api. Los datos que el
// cliente adelanta se guardan en memoria y `book()` da por hecha una reserva. Lo que no simula: la
// captura temprana del nombre y la lectura real de los datos, que dependen de la base y del modelo. Eso
// lo cubre la batería en vivo (docs/qa/BATERIA_CONVERSACIONAL.md).
//
// `sqls` es el SQL calificado v3 de la conversación, con la regla de dominio. La regla que cobra es la de Postgres
// (`register_qualification_sql`), probada caso por caso en tests/features/qualificationSqlV3.test.mjs.
import { readFileSync, readdirSync } from 'node:fs';
import createJiti from 'jiti';

const jiti = createJiti(import.meta.url);
const shared = (name) => jiti(`../../supabase/functions/_shared/${name}.ts`);
const engine = shared('qualifying-runtime');
const policy = shared('qualification-turn-policy');
const intent = shared('qualification-intent');
const visitor = shared('visitor-message');
const { hasLeadFieldCondition, leadFieldApplies, leadFieldConditionMatches, leadFieldIsRequired } = shared('lead-field-conditions');
const grouping = shared('lead-field-grouping');
const contact = shared('contact-offer');
const lopd = shared('lopd-notice');
const branches = shared('branch-questions');
const agenda = shared('agenda-slots');
const cases = shared('qualification-case');
const sqlRule = shared('qualified-sql-rule');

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
const present = (item) => item ? branches.presentQuestion(item) : null;

const reply = async (flow, runtime, message, business, addressForm = 'usted') => (await new AsyncFunction('$input', '$', nodeCode(flow, 'QUALIFICATION_DIRECT_REPLY'))(
    { first: () => ({ json: runtime }) },
    (name) => ({
        first: () => ({ json: ({
            Variables: { organization_name: business },
            'Message & Date': { message },
            // El trato lo lee el nodo de la línea «TRATO AL CLIENTE» del prompt publicado.
            RENDER_PROMPT_FROM_DB: { compiled_prompt: addressForm === 'tu' ? 'TRATO AL CLIENTE: tú.' : '' },
        })[name] ?? {} }),
        all: () => [],
    }),
))[0].json.output;

export const createConversation = ({ fixture, flow = 'reuniones', model = models.none, addressForm = 'usted', now = new Date('2027-01-04T15:00:00Z') }) => {
    const tree = fixture.tree;
    const business = fixture.business ?? 'Negocio de prueba';
    const request = { id: 1, status: 'active', state: null, turns: [] };
    let clock = now;
    let messages = 0;
    let lastReply = '';
    // La última cita de la conversación y si el equipo ya cerró el caso («Enviar al historial», venta, cita humana).
    let booking = null;
    let resolvedAt = null;
    const sqls = [];
    const messageId = () => `m${messages}`;
    let firstContact = true;
    let offerPending = false;
    const values = new Map();
    const skipped = new Set();
    const isRequired = (field) => leadFieldIsRequired(field, fixture.objective, request.state?.handoffAfterData === true);
    let modelCalls = 0;
    const askModel = async (input) => { modelCalls += 1; return model(input); };
    const commit = (state, action, keys = []) => {
        const before = request.state?.nodeKey ?? null;
        request.state = cases.stampExit(state, messageId(), clock);
        request.status = state?.status ?? (action === 'bypass' ? 'bypass' : 'active');
        request.turns.push({ action, before, after: state?.nodeKey ?? null, keys });
    };
    const fieldKey = (field) => (field.fieldKey === 'custom' ? field.customKey : field.fieldKey);
    const collects = (key) => (fixture.leadFields ?? []).some((field) => field.enabled === true && fieldKey(field) === key);
    // Lo que el cliente dio antes de que se le pidiera. En el runtime son filas de lead_request_values.
    const hold = (message) => {
        const held = visitor.extractHeldValues(message, fixture.country ?? 'EC');
        for (const [key, value] of [['email', held.email], ['phone', held.phone], ['full_name', held.fullName]]) {
            if (value && collects(key)) values.set(key, value);
        }
    };
    // Mismo reparto que leadFieldProgress del runtime: con «Pedir los datos en varios mensajes», la primera
    // tanda pendiente (leadMessageChunks). `remainingFields` es todo lo que falta, para las pruebas.
    const dataStep = () => {
        // «Datos generales para pasar al equipo» (2026-11-19): la etapa decide qué datos generales se piden.
        const pending = (fixture.leadFields ?? []).filter((field) => field.enabled === true
            && leadFieldApplies(field, request.state?.captures, request.state?.path, request.state?.handoffAfterData === true, request.state?.handoffFieldKeys)
            && !values.has(fieldKey(field)) && (isRequired(field) || !skipped.has(fieldKey(field))));
        const chunks = grouping.splitsLeadRequest(tree.config)
            ? grouping.leadMessageChunks(pending.filter((field) => field.valueType !== 'file'), true, (field) => hasLeadFieldCondition(field))
            : [];
        const shown = chunks.length ? chunks[0] : pending;
        return { status: request.status, action: 'ask_field', transition: true,
            fields: shown.map(fieldKey), remainingFields: pending.map(fieldKey) };
    };
    // Lo que presentLeadStep del runtime devuelve al cliente: con «Ofrecer contacto con un asesor sin
    // agendar» al pedir los datos, la oferta va una sola vez por solicitud.
    let contactOffered = false;
    // Aviso de protección de datos: una vez por lead, con el primer dato compartido (`lopdNoticeDue` del runtime).
    let lopdNotified = false;
    const presentData = () => {
        const step = dataStep();
        if (step.fields.length && lopd.lopdNoticeDue({ alreadyNotified: lopdNotified, fieldKeys: [...values.keys()] })) {
            lopdNotified = true;
            step.lopd = true;
        }
        // «Pedir datos antes de pasar al equipo»: con los datos completos, deriva en vez de ofrecer horarios.
        if (request.state?.handoffAfterData === true) {
            if (step.fields.length) return { ...step, handoffAfterData: true };
            const state = { ...request.state, status: 'handoff', nodeKey: null, attempts: 0, pendingOptionKeys: [] };
            commit(state, 'handoff');
            // El aviso de protección de datos viaja con la derivación si todavía no salió (`lopdPending`, 2026-12-15).
            const lopdPending = lopd.lopdNoticeDue({ alreadyNotified: lopdNotified, fieldKeys: [...values.keys()] });
            if (lopdPending) lopdNotified = true;
            return { action: 'handoff', status: 'handoff', handoffReason: request.state?.handoffReason === 'no_match' ? 'no_match' : 'configured_option', handoffAfterData: true,
                bookingAvailable: policy.canResumeBooking(tree, state), ...(lopdPending ? { lopdPending } : {}) };
        }
        const offer = contact.contactOfferSettings(tree.config);
        if (offer.enabled && offer.moment === 'data' && !contactOffered && step.fields.length) {
            contactOffered = true;
            step.offerContact = offer.text;
        }
        return step;
    };
    const respond = (decision, turn, routeChangedTo) => {
        commit(decision.state, decision.action, decision.selectedOptionKeys);
        // forgetAbandonedRouteValues del runtime: solo los datos de la ruta que dejó (nunca por etapa).
        if (routeChangedTo) {
            for (const field of fixture.leadFields ?? []) {
                if (!leadFieldConditionMatches(field, request.state?.captures, request.state?.path)) values.delete(fieldKey(field));
            }
        }
        if (decision.action === 'qualified' || decision.action === 'bypass') {
            return { ...presentData(), transition: !routeChangedTo, routeChangedTo };
        }
        return {
            action: decision.action,
            status: decision.state?.status ?? 'active',
            noted: decision.noted === true,
            question: present(decision.question),
            handoffReason: decision.action === 'handoff' ? decision.state?.handoffReason : undefined,
            bookingAvailable: decision.action === 'handoff' ? policy.canResumeBooking(tree, decision.state) : undefined,
            routeChangedTo,
            messageKind: decision.messageKind,
            turn,
        };
    };

    const fieldsPending = () => dataStep().fields.length > 0;
    // register_qualification_sql: un SQL por solicitud, y cuenta si el caso anterior de este lead ya se cerró.
    const trackSql = () => {
        const exit = request.state?.exit;
        if (!exit || sqls.some((item) => item.requestId === request.id)) return;
        const rule = sqlRule.sqlRuleForExit(exit, [...values].some(([fieldKey, value]) => sqlRule.countsAsLeadDatum({ fieldKey, value: String(value) })));
        if (!rule) return;
        const prior = sqls.filter((item) => item.counts).at(-1);
        const open = prior && !(resolvedAt && resolvedAt > prior.at) && !(booking && cases.appointmentHasPassed([booking], clock));
        sqls.push({ requestId: request.id, rule, messageId: exit.messageId, answer: exit.optionKeys, at: clock, counts: !open });
    };
    const freshRequest = () => {
        skipped.clear();
        const routeBound = new Set((fixture.leadFields ?? []).filter((field) => !leadFieldConditionMatches(field, {}, [])).map(fieldKey));
        for (const key of [...values.keys()]) if (routeBound.has(key)) values.delete(key);
        Object.assign(request, { id: request.id + 1, status: 'active', state: null, turns: [] });
    };
    // caseResolvedByTeam del runtime: el equipo cerró el caso después de la respuesta que lo llevó ahí.
    const caseResolved = () => Boolean(resolvedAt && request.state?.exit?.at && resolvedAt.toISOString() > request.state.exit.at);
    /** La sede elegida y la agenda, como las arma presentLeadStep al pasar a los horarios. */
    const outsideHours = (message) => {
        const branch = fixture.objective === 'appointments' ? request.state?.location : null;
        if (!branch || !fixture.agenda || fieldsPending()) return null;
        const freeDays = agenda.computeFreeSlots({ timezone: fixture.agenda.timezone, now: clock,
            intervalMinutes: fixture.agenda.intervalMinutes, durationMinutes: fixture.agenda.durationMinutes,
            capacity: fixture.agenda.capacityPerSlot, weeklyHours: branch.weeklyHours, booked: [], horizonDays: 30, maxDays: 30 });
        return agenda.outsideBranchHoursReply({ branchName: branch.name, weeklyHours: branch.weeklyHours, durationMinutes: fixture.agenda.durationMinutes,
            timezone: fixture.agenda.timezone, now: clock, message, previous: lastReply, freeDays });
    };
    // Mismo orden que la acción `advance` del runtime.
    const advance = async (message, firstKind, fullMessage) => {
        const globalIntent = intent.classifyGlobalConversationIntent(message);
        const kind = visitor.classifyVisitorMessage(message);
        const offerStood = offerPending;
        const acceptedOffer = offerStood && intent.acceptsHumanHandoff(message);
        const dataStage = request.status === 'qualified' || request.status === 'bypass';
        // «Ofrecer contacto con un asesor sin agendar»: en datos o agenda, «solo envíeme la cotización» pide una persona.
        const contactAccepted = dataStage && contact.contactOfferSettings(tree.config).enabled && contact.acceptsContactOffer(message);
        const humanRequested = policy.asksForPerson({ tree, state: request.state, message }) || acceptedOffer || contactAccepted;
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
        // Tras reservar, lo que sigue lo atiende el asistente normal, salvo otra reserva o pedir una persona.
        if (request.status === 'reserved') {
            const bookingPassed = Boolean(booking) && cases.appointmentHasPassed([booking], clock);
            if (!humanRequested && policy.planAfterBooking({ tree, state: request.state, message, bookingPassed }) === 'stay') {
                return { stage: 'off', action: 'disabled', reason: 'booked', status: 'reserved' };
            }
            const afterBooking = humanRequested ? null : policy.afterBookingRouteChange({ tree, state: request.state, message, bookingPassed });
            freshRequest();
            // Otra opción del árbol tras reservar: la solicitud nueva arranca en esa ruta.
            if (afterBooking) return respond(afterBooking.decision, afterBooking.turn, afterBooking.label);
        }
        // «¿Desea agendar su cita en esta sede?» vale solo para el mensaje siguiente.
        const branchOffer = humanRequested ? null : branches.planBranchOffer(tree, request.state, message);
        request.state = branches.withoutBranchOffer(request.state);
        if (branchOffer?.kind === 'accept') return respond(branchOffer.decision, branchOffer.turn);
        if (branchOffer) return respond({ action: 'clarify', state: branchOffer.state, question: branchOffer.question, selectedOptionKeys: [], messageKind: 'declines_person' }, null);
        const dataNow = request.status === 'qualified' || request.status === 'bypass';
        const open = question(tree, request.state?.nodeKey ?? null)?.answerKind === 'free_text';
        if (!dataNow && !open) hold(fullMessage);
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
        const rejected = request.status === 'disqualified' && !humanRequested;
        if (request.status === 'handoff' || rejected) {
            const lastHandoff = [...request.turns].reverse().find((turn) => turn.action === 'handoff');
            const plan = policy.planHandoffReentry({ tree, state: request.state, message, stuckNodeKey: lastHandoff?.before ?? null });
            // El equipo ya cerró ese caso y vuelve por otra cosa: solicitud nueva, desde la primera pregunta.
            if (plan.kind !== 'stay' && caseResolved()) {
                freshRequest();
                return advance(message, firstKind, fullMessage);
            }
            if (plan.kind === 'unreachable' && !rejected) return { status: 'handoff', action: 'booking_unreachable' };
            if (plan.kind === 'reopen' && !plan.decision) {
                commit(plan.state, 'resume');
                return { status: 'active', action: 'offer_declined', reason: plan.reason, question: present(question(tree, plan.state.nodeKey)) };
            }
            if (plan.kind === 'reopen') return respond(plan.decision, plan.turn);
            if (plan.kind === 'stay' && plan.state) commit(plan.state, 'answer_catalog');
            return { status: request.status, action: globalIntent === 'human_request' ? 'handoff_pending' : 'answer_catalog',
                bookingAvailable: !rejected && policy.canResumeBooking(tree, request.state) };
        }
        if (request.status === 'active' && request.state?.nodeKey && intent.looksLikeConfusion(message)) {
            return { status: 'active', action: 'explain_question', question: present(question(tree, request.state.nodeKey)) };
        }
        if (humanRequested) {
            const turn = { text: message, intent: 'human_request' };
            return respond(engine.advanceQualifyingTurn(tree, request.state, turn), turn);
        }
        if (request.status === 'qualified' && intent.wantsToBook(message) && caseResolved()) {
            freshRequest();
            return advance(message, firstKind, fullMessage);
        }
        let namedBranch = null;
        if (fixture.objective === 'appointments' && (request.status === 'active' || request.status === 'qualified')) {
            const data = request.status === 'qualified';
            const plan = branches.planBranchQuestion({ tree, state: request.state, message, awaiting: data ? (fieldsPending() ? 'field' : 'booking') : 'question' });
            if (plan) {
                if (plan.state) commit(plan.state, 'answer_catalog');
                const step = data && fieldsPending() ? dataStep() : null;
                return { status: request.status, action: 'location_info', objective: fixture.objective,
                    text: data && !step ? `${plan.text}\n\n¿Qué día y a qué hora le gustaría agendar su cita?` : plan.text,
                    question: present(plan.question), ...(step ? { fields: step.fields, prompt: '¿Me comparte los datos que faltan?' } : {}) };
            }
            if (!data && branches.booksNamedBranch(tree, message)) namedBranch = { text: message, intent: request.state ? 'answer' : 'advance' };
        }
        const routeChange = namedBranch ? null : policy.planRouteChange({ tree, state: request.state, message });
        if (routeChange) return respond(routeChange.decision, routeChange.turn, routeChange.label);
        if (dataStage) {
            const fillerKind = fieldsPending() ? policy.fieldFillerKind({ message: fullMessage, customField: false }) : null;
            if (fillerKind) return { ...presentData(), transition: false, messageKind: fillerKind };
            if (intent.looksLikeInformationRequest(message) || kind === 'objection') {
                const step = dataStep();
                return { status: request.status, action: 'answer_catalog', fields: step.fields, remainingFields: step.remainingFields };
            }
            const outside = outsideHours(message);
            if (outside) return { status: request.status, action: 'location_info', text: outside };
            return presentData();
        }
        const opensWithGreeting = request.state === null && request.status === 'active'
            && (firstContact ? firstKind === 'greeting' : globalIntent === 'greeting');
        if (opensWithGreeting) {
            if (request.turns.length) return { action: 'welcome_repeat' };
            commit(null, 'welcome');
            return { action: 'welcome' };
        }
        let turn = namedBranch ?? await policy.interpretQualifyingMessage({ tree, state: request.state, message, askModel });
        if (firstKind === 'booking' && turn.intent === 'information') turn = { text: message, intent: 'advance' };
        if (request.state === null && request.status === 'active') {
            if (turn.intent === 'information') {
                // Igual que qualification-runtime-api: la pregunta lo ubica en su rama, sin elegir por él.
                const start = engine.positionForQuestion(tree, null, message);
                commit(start.state, 'answer_catalog');
                return { action: firstKind === 'about' ? 'welcome_answer' : 'answer_catalog', status: start.state?.status,
                    question: start.action === 'ask' ? present(start.question) : null };
            }
        }
        return respond(engine.advanceQualifyingTurn(tree, request.state, turn), turn);
    };

    return {
        request,
        values,
        /** SQL calificados de la conversación: `counts: false` es «mismo caso todavía abierto». */
        sqls,
        /** El cliente comparte un dato (lo que en producción escribe lead_request_values). */
        give: (key, value) => { values.set(key, value); trackSql(); },
        /**
         * El mensaje con el que responde a los datos pedidos: guarda lo que dio y omite lo opcional que se le mostró, como
         * hace el runtime con skip_qualification_lead_field. Lo obligatorio que falta se vuelve a pedir.
         */
        answerData: async function (given, message = Object.values(given).join(' ')) {
            const shown = dataStep().fields;
            for (const [key, value] of Object.entries(given)) values.set(key, value);
            for (const field of fixture.leadFields ?? []) {
                if (shown.includes(fieldKey(field)) && !values.has(fieldKey(field)) && !isRequired(field)) skipped.add(fieldKey(field));
            }
            trackSql();
            return this.send(message);
        },
        /** Da por hecha la reserva: lo que en producción cierra confirm_qualification_booking. */
        book: (date = null, time = null) => {
            request.status = 'reserved';
            if (date) booking = { appointment_date: date, appointment_time: time, business_timezone: 'America/Guayaquil', status: 'scheduled' };
        },
        /** El equipo cierra el caso: sale de «Leads por atender». */
        resolveByTeam: () => { resolvedAt = new Date(clock.getTime() + 1000); },
        /** Pasa el tiempo («vuelve en otro mes»). */
        travelTo: (date) => { clock = date; },
        get modelCalls() { return modelCalls; },
        send: async (raw) => {
            const fullMessage = intent.withoutChannelCommand(raw) || String(raw).trim();
            const message = visitor.withoutHeldValues(fullMessage) || fullMessage;
            const firstKind = firstContact ? intent.classifyFirstMessage(message) : null;
            messages += 1;
            const runtime = await advance(message, firstKind, fullMessage);
            trackSql();
            const direct = directActions(flow).includes(runtime.action);
            // Un dato pendiente o una consulta los redacta el modelo: aquí no se redactan.
            const text = direct ? await reply(flow, { ...runtime, firstContact, firstKind }, message, business, addressForm) : null;
            firstContact = false;
            lastReply = text ?? '';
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
            // «Pedir datos antes de pasar al equipo» en la respuesta libre: termina en la etapa de datos, no derivado.
            else routes.push({ steps: [...steps, step], end: (node.completionOutcome ?? 'handoff') === 'handoff' && node.completionCollectDataBeforeHandoff === true ? 'handoff_data' : node.completionOutcome ?? 'handoff' });
            return;
        }
        for (const option of node.options) {
            const step = { node, answer: option };
            const next = option.outcome === 'continue' && option.nextQuestionKey ? question(tree, option.nextQuestionKey) : null;
            if (next && !seen.has(next.nodeKey)) walk(next, [...steps, step], new Set([...seen, next.nodeKey]));
            else routes.push({ steps: [...steps, step], end: next || option.outcome === 'continue' ? 'handoff'
                : option.outcome === 'handoff' && option.collectDataBeforeHandoff === true ? 'handoff_data' : option.outcome });
        }
    };
    walk(root, [], new Set([root.nodeKey]));
    return routes;
};

// `handoff_data`: la salida pide datos antes de pasar al equipo, así que la solicitud queda en la etapa de datos.
export const expectedStatus = (end) => (end === 'qualify' || end === 'handoff_data' ? 'qualified'
    : end === 'disqualify' ? 'disqualified' : 'handoff');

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
