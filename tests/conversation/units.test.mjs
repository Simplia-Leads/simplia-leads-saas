// Piezas sueltas de la corrección de la conversación 8 (N8N_WORKFLOW.md §78).
import assert from 'node:assert/strict';
import test from 'node:test';
import createJiti from 'jiti';
import { loadFixture } from './simulator.mjs';

const jiti = createJiti(import.meta.url);
const engine = jiti('../../supabase/functions/_shared/qualifying-runtime.ts');
const { chatModelParams, resolveBotModel, DEFAULT_BOT_MODEL } = jiti('../../supabase/functions/_shared/bot-model.ts');
const { handoffLabels, handoffAskedForPerson, resolveHandoffRecipient } = jiti('../../supabase/functions/_shared/handoff-email.ts');
const { withoutChannelCommand, classifyFirstMessage } = jiti('../../supabase/functions/_shared/qualification-intent.ts');
const { collectQualifyingWarnings } = jiti('../../src/domain/bre/qualifyingWarnings.ts');

const prodeseg = loadFixture('real/prodeseg').tree;
const seguroCotizacion = prodeseg.questions.find((item) => item.nodeKey === 'seguro_cotizacion');

test('canReachBooking sigue las mismas flechas que el motor', () => {
    assert.equal(engine.canReachBooking(prodeseg, 'intencion_principal'), true);
    assert.equal(engine.canReachBooking(prodeseg, 'seguro_cotizacion'), true);
    assert.equal(engine.canReachBooking(prodeseg, 'seguro_asesoria'), false, 'todas sus opciones derivan');
    assert.equal(engine.canReachBooking(prodeseg, 'no_existe'), false);
});

test('canReachBooking soporta preguntas abiertas y no se cuelga con un ciclo', () => {
    const tree = { config: { enabled: true }, questions: [
        { nodeKey: 'a', isRoot: true, isRequired: true, answerKind: 'free_text', nextQuestionKey: 'b', options: [] },
        { nodeKey: 'b', isRoot: false, isRequired: true, answerKind: 'free_text', completionOutcome: 'qualify', options: [] },
        { nodeKey: 'c', isRoot: false, isRequired: true, answerKind: 'single_choice', options: [
            { optionKey: 'x', label: 'X', outcome: 'continue', nextQuestionKey: 'd' }] },
        { nodeKey: 'd', isRoot: false, isRequired: true, answerKind: 'single_choice', options: [
            { optionKey: 'y', label: 'Y', outcome: 'continue', nextQuestionKey: 'c' }] },
        { nodeKey: 'e', isRoot: false, isRequired: false, answerKind: 'single_choice', fallbackOutcome: 'qualify', options: [
            { optionKey: 'z', label: 'Z', outcome: 'handoff' }] },
    ] };
    assert.equal(engine.canReachBooking(tree, 'a'), true);
    assert.equal(engine.canReachBooking(tree, 'c'), false, 'un ciclo sin salida no llega a agenda');
    assert.equal(engine.canReachBooking(tree, 'e'), true, 'omitir una pregunta opcional también puede llegar');
});

test('resolveReentry vuelve a la última pregunta que sí llega a agenda', () => {
    const state = {
        status: 'handoff', nodeKey: null, attempts: 0, pendingOptionKeys: [],
        captures: { necesidad_principal: 'Solicitar asesoría', producto_interes: 'Seguro Médico' },
        path: [
            { nodeKey: 'intencion_principal', exit: 'option', optionKeys: ['asesoria'] },
            { nodeKey: 'seguro_asesoria', exit: 'option', optionKeys: ['medico'] },
        ],
        handoffReason: 'configured_option', handoffNodeKey: 'seguro_asesoria',
    };
    const reopened = engine.resolveReentry(prodeseg, state);
    assert.equal(reopened.status, 'active');
    assert.equal(reopened.nodeKey, 'intencion_principal');
    assert.deepEqual(reopened.path, []);
    assert.deepEqual(reopened.captures, {}, 'ninguna captura de la rama abandonada');
    assert.equal(reopened.handoffReason, undefined);
    assert.equal(reopened.reopenCount, 1);
    assert.deepEqual(reopened.mentions, ['Seguro Médico'], 'la respuesta abandonada queda como algo que dijo');
});

test('resolveReentry conserva lo anterior a la pregunta donde se atascó', () => {
    const state = {
        status: 'handoff', nodeKey: null, attempts: 0, pendingOptionKeys: [],
        captures: { necesidad_principal: 'Solicitar una cotización' },
        path: [{ nodeKey: 'intencion_principal', exit: 'option', optionKeys: ['cotizacion'] }],
        handoffReason: 'no_match', handoffNodeKey: 'seguro_cotizacion',
    };
    const reopened = engine.resolveReentry(prodeseg, state);
    assert.equal(reopened.nodeKey, 'seguro_cotizacion');
    assert.deepEqual(reopened.path.map((step) => step.nodeKey), ['intencion_principal']);
    assert.deepEqual(reopened.captures, { necesidad_principal: 'Solicitar una cotización' });
});

test('resolveReentry atiende solicitudes viejas sin recorrido y sin motivo', () => {
    const legacy = { status: 'handoff', nodeKey: null, attempts: 0, pendingOptionKeys: [], captures: {} };
    assert.equal(engine.resolveReentry(prodeseg, legacy, 'seguro_cotizacion').nodeKey, 'seguro_cotizacion');
    assert.equal(engine.resolveReentry(prodeseg, legacy, 'seguro_asesoria').nodeKey, 'intencion_principal');
    assert.equal(engine.resolveReentry(prodeseg, null).nodeKey, 'intencion_principal');
});

test('resolveReentry devuelve null si ninguna pregunta llega a agenda', () => {
    assert.equal(engine.resolveReentry(loadFixture('synthetic/disqualify-and-dead-end').tree, null), null);
});

test('una mención exige la etiqueta completa, sin negación, número ni opción genérica', () => {
    const key = (text) => engine.matchMentionedOptionKey(seguroCotizacion, text);
    assert.equal(key('Estoy buscando un seguro médico'), 'medico');
    assert.equal(key('necesito uno para mi vehículo'), 'vehicular');
    assert.equal(key('2'), null);
    assert.equal(key('la segunda'), null);
    assert.equal(key('no quiero seguro médico'), null);
    assert.equal(key('otro seguro'), null, '«Otro» solo se elige a propósito');
    assert.equal(key('seguro de accidentes'), null, 'falta parte de la etiqueta');
    assert.equal(key('médico o de vida'), null, 'si nombra dos no se decide por él');
});

test('una opción redactada como negación solo se elige con su texto exacto', () => {
    const asesoria = prodeseg.questions.find((item) => item.nodeKey === 'seguro_asesoria');
    assert.deepEqual(engine.matchQualifyingOptionKeys(asesoria, 'estoy buscando un seguro'), []);
    assert.deepEqual(engine.matchQualifyingOptionKeys(asesoria, 'No estoy seguro'), ['no_seguro']);
});

test('misma familia de palabras: «cotización» responde «cotizar» y «vehículo» responde «vehicular»', () => {
    const root = { nodeKey: 'r', answerKind: 'single_choice', options: [
        { optionKey: 'c', label: 'Quiero cotizar', outcome: 'qualify' },
        { optionKey: 'v', label: 'Seguro vehicular', outcome: 'qualify' },
    ] };
    assert.deepEqual(engine.matchQualifyingOptionKeys(root, 'una cotización'), ['c']);
    assert.deepEqual(engine.matchQualifyingOptionKeys(root, 'para mi vehículo'), ['v']);
    assert.deepEqual(engine.matchQualifyingOptionKeys(root, 'mi cotillón'), [], 'parecerse al principio no basta');
});

test('«/start» solo es una apertura; lo que viene detrás es el mensaje', () => {
    assert.equal(withoutChannelCommand('/start'), '');
    assert.equal(withoutChannelCommand('/start\nHola, estoy buscando un seguro'), 'Hola, estoy buscando un seguro');
    assert.equal(withoutChannelCommand('/starting'), '/starting');
    assert.equal(classifyFirstMessage('/start'), 'greeting');
    assert.equal(classifyFirstMessage('/start\nHola'), 'greeting');
    assert.equal(classifyFirstMessage('/start\nHola, estoy buscando un seguro'), 'intent');
    assert.equal(classifyFirstMessage('/start\nquiero agendar una cita'), 'booking');
});

test('el modelo sale de los datos, con respaldo y sin aceptar cualquier texto', () => {
    assert.equal(resolveBotModel(null, null), DEFAULT_BOT_MODEL);
    assert.equal(resolveBotModel(null, { model: 'gpt-6-luna' }), 'gpt-6-luna');
    assert.equal(resolveBotModel('gpt-4.1-mini', { model: 'gpt-6-luna' }), 'gpt-4.1-mini', 'un negocio gana sobre el global');
    assert.equal(resolveBotModel('', { model: 'gpt-6-luna' }), 'gpt-6-luna');
    assert.equal(resolveBotModel('x; drop table', null), DEFAULT_BOT_MODEL);
});

test('un modelo de razonamiento no recibe temperature', () => {
    assert.deepEqual(chatModelParams('gpt-4.1-mini', 0), { model: 'gpt-4.1-mini', temperature: 0 });
    const luna = chatModelParams('gpt-6-luna', 0);
    assert.equal('temperature' in luna, false);
    assert.equal(luna.reasoning_effort, 'none', 'gpt-6 no admite minimal');
    assert.equal(chatModelParams('gpt-5.4-mini', 0).reasoning_effort, 'low');
});

test('el aviso de derivación llega a alguien aunque el negocio no configurara correos', () => {
    assert.equal(resolveHandoffRecipient({ doubts_email: 'a@x.com', bot_events_email: 'b@x.com' }, 'c@x.com'), 'a@x.com');
    assert.equal(resolveHandoffRecipient({ doubts_email: null, bot_events_email: 'b@x.com' }, 'c@x.com'), 'b@x.com');
    assert.equal(resolveHandoffRecipient(null, 'c@x.com'), 'c@x.com');
    assert.equal(resolveHandoffRecipient(null, null), '');
});

test('el despachador no factura una derivación: «interesado» solo si pidió una persona o ya había calificado', () => {
    const filtro = 'Una respuesta del filtro requiere seguimiento del equipo.';
    assert.deepEqual(handoffLabels([], 'configured_option', filtro), ['tiene_dudas']);
    assert.deepEqual(handoffLabels(['solicita_informacion'], 'no_match', filtro), ['tiene_dudas']);
    assert.deepEqual(handoffLabels([], 'human_request', filtro), ['tiene_dudas', 'interesado']);
    assert.deepEqual(handoffLabels(['interesado'], 'configured_option', filtro), ['tiene_dudas', 'interesado']);
    assert.deepEqual(handoffLabels(['seguimiento_humano'], 'configured_option', filtro), ['seguimiento_humano', 'tiene_dudas']);
});

test('solicitudes viejas sin motivo: el texto de la cola dice si pidió una persona', () => {
    assert.equal(handoffAskedForPerson(undefined, 'El visitante solicitó atención de una persona del equipo.'), true);
    assert.equal(handoffAskedForPerson(undefined, 'Una respuesta del filtro requiere seguimiento del equipo.'), false);
    assert.equal(handoffAskedForPerson('human_request', 'Una respuesta del filtro requiere seguimiento del equipo.'), true);
});

test('el editor avisa de la pregunta que no lleva a agendar, sin bloquear', () => {
    const warnings = collectQualifyingWarnings(prodeseg);
    const dead = warnings.filter((item) => item.id.startsWith('no-booking-path:'));
    assert.deepEqual(dead.map((item) => item.questionKey), ['seguro_asesoria']);
    assert.match(dead[0].message, /no lleva a agendar/);
});
