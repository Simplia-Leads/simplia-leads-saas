// Piezas sueltas de la corrección de la conversación 8 (N8N_WORKFLOW.md §78).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import createJiti from 'jiti';
import { loadFixture } from './simulator.mjs';

const jiti = createJiti(import.meta.url);
const engine = jiti('../../supabase/functions/_shared/qualifying-runtime.ts');
const { chatModelParams, resolveBotModel, DEFAULT_BOT_MODEL } = jiti('../../supabase/functions/_shared/bot-model.ts');
const { handoffLabels, handoffAskedForPerson, resolveHandoffRecipient } = jiti('../../supabase/functions/_shared/handoff-email.ts');
const { withoutChannelCommand, classifyFirstMessage, extractPersonName } = jiti('../../supabase/functions/_shared/qualification-intent.ts');
const { collectQualifyingWarnings } = jiti('../../src/domain/bre/qualifyingWarnings.ts');

const { classifyVisitorMessage, extractHeldValues } = jiti('../../supabase/functions/_shared/visitor-message.ts');
const { classifyGlobalConversationIntent, declinesPerson, managesBooking, standsAloneAsDoubt, wantsToBook } = jiti('../../supabase/functions/_shared/qualification-intent.ts');

const prodeseg = loadFixture('real/prodeseg').tree;
const seguroCotizacion = prodeseg.questions.find((item) => item.nodeKey === 'seguro_cotizacion');

test('lo que se responde pensando en agendar no se guarda como nombre', () => {
    // QA por el chat, 2026-11-05: «el primer horario disponible» quedó como nombre y el cliente leyó «¡Recuerde El!».
    for (const text of ['el primer horario disponible', 'El primer horario disponible', 'primer horario disponible', 'cualquier horario',
        'lo antes posible', 'en la tarde', 'el viernes', 'viernes en la mañana', 'la primera opción', 'La primera', 'el que tengan', 'a las diez',
        'mañana temprano', 'cuando puedan']) {
        assert.equal(extractPersonName(text).name, null, text);
    }
    for (const [text, expected] of [['Ana Pérez', 'Ana Pérez'], ['jaime cevallos', 'jaime cevallos'], ['María de la Cruz', 'María de la Cruz'],
        ['De la Torre Ana', 'De la Torre Ana'], ['Del Pozo Juan', 'Del Pozo Juan'], ['La Torre Ana', 'La Torre Ana'],
        ['Juan de los Ángeles Pérez', 'Juan de los Ángeles Pérez'], ['Segundo Mora', 'Segundo Mora'], ['Julio Abril', 'Julio Abril'], ['Domingo Paz', 'Domingo Paz'],
        ['me llamo Ana Pérez', 'Ana Pérez'], ['soy Luis Mora', 'Luis Mora']]) {
        assert.equal(extractPersonName(text).name, expected, text);
    }
});

test('classifyVisitorMessage distingue lo que no es una respuesta, sin modelo', () => {
    const cases = {
        greeting: ['hola', 'Holaaa', 'buenas tardes', 'buenos días', 'hola que tal', 'hola buenas', 'hola gracias'],
        acknowledgement: ['gracias', 'muchas gracias', 'ok', 'okey', 'listo', 'perfecto', 'de acuerdo', 'sí', 'ya', '👍', '.', '...',
            'ok gracias por la información', 'gracias por su ayuda', 'muy amable', 'está bien', 'entendido'],
        declines_person: ['no quiero un asesor', 'no necesito un asesor', 'no quiero hablar con nadie', 'no necesito ayuda',
            'prefiero seguir por aquí', 'sigamos', 'no hace falta un asesor'],
        manage_booking: ['quiero cancelar mi cita', 'cancelar', 'quiero cancelar', 'anular la reunión', 'necesito reagendar',
            'quiero cambiar la hora', 'mover mi cita para otro día', 'reprogramar por favor'],
        no_interest: ['no me interesa', 'ya no me interesa', 'por ahora no me interesa', 'no gracias', 'no, gracias',
            'no estoy interesada', 'no quiero', 'ya no quiero nada', 'no quiero nada de eso', 'solo preguntaba', 'olvídalo',
            'gracias, no me interesa', 'la verdad no me interesa', 'no es lo que busco'],
        postpone: ['no', 'después', 'luego', 'más tarde', 'lo voy a pensar', 'déjame pensarlo', 'mejor después', 'ahora no',
            'ok no', 'ahora no puedo', 'estoy ocupado', 'te escribo luego', 'le aviso', 'hasta luego', 'chao', 'gracias, hasta luego'],
        objection: ['está muy caro', 'es muy caro', 'demasiado cara', 'no me alcanza', 'no tengo presupuesto', 'no tengo dinero'],
        data_ahead: ['Ana Pérez', 'me llamo Ana', 'mi nombre es Ana Pérez', 'soy Ana', 'hola, soy Ana', '0991234567', '+593 99 123 4567',
            'ana@correo.com', 'el martes a las 10', 'mañana', 'a las 15:30', '12/11', '12 de noviembre'],
        other: ['asdfgh', 'carro', 'seguro médico', 'Seguro Médico', 'tuve un siniestro', 'quiero cotizar', 'ana perez',
            'mi sistema no funciona', 'cancelar mi seguro actual', 'quiero cambiar de seguro', 'no quiero el vehicular', 'no quiero asesoría, quiero cotizar'],
    };
    for (const [kind, messages] of Object.entries(cases)) {
        for (const message of messages) assert.equal(classifyVisitorMessage(message), kind, message);
    }
});

test('un dato adelantado solo se guarda si no puede ser otra cosa', () => {
    const cases = [
        ['Soy Ana Pérez, 0991234567, ana@correo.com, quiero cotizar', { fullName: 'Ana Pérez', phone: '0991234567', email: 'ana@correo.com' }],
        ['Soy Ana, 099 123 4567 y quiero cotizar', { firstName: 'Ana', phone: '0991234567' }],
        ['me llamo ana perez', { fullName: 'Ana Perez' }],
        ['mi numero es 0991234567', { phone: '0991234567' }],
        ['ana@correo.com.', { email: 'ana@correo.com' }],
        ['mi correo es ana@correo.com y mi cel 0987654321', { email: 'ana@correo.com', phone: '0987654321' }],
        // Parecen datos y no lo son.
        ['soy de Quito', {}], ['soy abogado', {}], ['no soy Ana', {}], ['soy muy feliz con el servicio', {}], ['soy cliente de ustedes', {}],
        ['Toyota Corolla', {}], ['Ana Pérez', {}], ['mi presupuesto es 1500000', {}], ['tengo 2 carros valor 15000000', {}], ['quiero cotizar', {}],
    ];
    for (const [message, expected] of cases) assert.deepEqual(extractHeldValues(message, 'EC'), expected, message);
});

test('cancelar o mover una reserva no es pedir una, y cancelar otra cosa tampoco es cancelar una reserva', () => {
    for (const message of ['quiero cancelar mi cita', 'quiero cambiar la hora de mi reunión', 'reagendar', 'cancelar por favor']) {
        assert.equal(managesBooking(message), true, message);
        assert.equal(wantsToBook(message), false, message);
        assert.notEqual(classifyFirstMessage(message), 'booking', message);
    }
    for (const message of ['cancelar mi seguro actual', 'quiero cambiar de seguro', 'no quiero cancelar la cita', 'quiero agendar']) {
        assert.equal(managesBooking(message), false, message);
    }
    assert.equal(wantsToBook('quiero agendar una cita'), true);
});

test('pedir una persona: la negación, «para otra persona» y la palabra sola', () => {
    for (const message of ['no quiero un asesor', 'no necesito hablar con una persona', 'prefiero seguir por aquí']) {
        assert.equal(declinesPerson(message), true, message);
        assert.notEqual(classifyGlobalConversationIntent(message), 'human_request', message);
    }
    for (const message of ['es para otra persona', 'quiero para otra persona', 'para mi persona']) {
        assert.notEqual(classifyGlobalConversationIntent(message), 'human_request', message);
    }
    for (const message of ['persona', 'una persona', 'con una persona', 'quiero hablar con alguien', 'quiero un asesor']) {
        assert.equal(classifyGlobalConversationIntent(message), 'human_request', message);
    }
    assert.equal(declinesPerson('no quiero asesoría, quiero cotizar'), false, 'habla del servicio, no de la persona');
});

test('solo una duda o una queja sin nada más ofrece una persona', () => {
    for (const message of ['tengo dudas', 'tengo una duda', 'necesito ayuda', 'ayuda', 'estoy confundido', 'esto no sirve',
        'esto no sirve para nada', 'no funciona', 'no me ayudas', 'pésimo servicio', 'qué mal', 'estoy molesto']) {
        assert.equal(standsAloneAsDoubt(message), true, message);
        assert.equal(classifyGlobalConversationIntent(message), 'human_doubt', message);
    }
    for (const message of ['tengo dudas sobre el deducible', 'necesito ayuda con un seguro vehicular', 'mi sistema no funciona',
        'mi seguro anterior fue pésimo', 'me estafaron con el seguro']) {
        assert.equal(standsAloneAsDoubt(message), false, message);
    }
});

test('un error de escritura exige más cuanto más corta es la palabra', () => {
    const option = (label) => ({ optionKey: 'x', label, displayOrder: 1, outcome: 'qualify' });
    const question = (...labels) => ({ nodeKey: 'q', answerKind: 'single_choice', isRequired: false,
        options: labels.map((label, index) => ({ ...option(label), optionKey: `o${index}`, displayOrder: index })) });
    const pick = (labels, text) => engine.matchQualifyingOptionKeys(question(...labels), text);
    const labels = ['Vehicular', 'Médico', 'Vida', 'Hogar', 'Costa', 'Sierra'];
    for (const [text, key] of [['hogra', 'o3'], ['meidco', 'o1'], ['medica', 'o1'], ['vehciul', 'o0'], ['veicular', 'o0'], ['sierrra', 'o5']]) {
        assert.deepEqual(pick(labels, text), [key], `${text} es un error de escritura`);
    }
    for (const text of ['hola', 'hora', 'cosa', 'costo', 'medio', 'media', 'tierra', 'video']) {
        assert.deepEqual(pick(labels, text), [], `${text} es otra palabra`);
    }
});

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

test('el despachador escribe una sola etiqueta: tiene_dudas si pidió una persona, gestion_humana si lo decidió el árbol', () => {
    const filtro = 'Una respuesta del filtro requiere seguimiento del equipo.';
    const labels = (...args) => handoffLabels(...args).labels;
    assert.deepEqual(labels([], 'configured_option', filtro), ['gestion_humana']);
    assert.deepEqual(labels(['solicita_informacion'], 'no_match', filtro), ['gestion_humana']);
    assert.deepEqual(labels([], 'human_request', filtro), ['tiene_dudas']);
    assert.deepEqual(labels(['interesado'], 'configured_option', filtro), ['gestion_humana']);
    assert.deepEqual(labels(['seguimiento_humano'], 'configured_option', filtro), ['gestion_humana']);
    assert.deepEqual(labels([], undefined, filtro), ['gestion_humana'], 'solicitud vieja sin motivo: el texto del filtro');
    assert.equal(handoffLabels(['cita_agendada'], 'human_request', filtro).changed, false, 'ya reservó');
    assert.equal(handoffLabels(['venta_exitosa'], 'human_request', filtro).changed, false, 'lo cerró una persona');
    assert.equal(handoffLabels(['interesado'], 'human_request', filtro, true).changed, false, 'está en el Historial');
});

test('solicitudes viejas sin motivo: el texto de la cola dice si pidió una persona', () => {
    assert.equal(handoffAskedForPerson(undefined, 'El visitante solicitó atención de una persona del equipo.'), true);
    assert.equal(handoffAskedForPerson(undefined, 'Una respuesta del filtro requiere seguimiento del equipo.'), false);
    assert.equal(handoffAskedForPerson('human_request', 'Una respuesta del filtro requiere seguimiento del equipo.'), true);
});

// Decisión del dueño (2026-12-22): una pregunta que siempre pasa al equipo es un flujo válido, no un error.
test('el editor ya no avisa de la pregunta que no lleva a agendar', () => {
    const warnings = collectQualifyingWarnings(prodeseg);
    assert.equal(warnings.some((item) => item.id.startsWith('no-booking-path:')), false);
    assert.equal(warnings.some((item) => /no lleva a agendar/.test(item.message)), false);
});

// PRODESEG, conversación 19 (2026-11-18): el cliente dio todo en un mensaje y se le pidió el celular tres veces.
const grouping = jiti('../../supabase/functions/_shared/lead-field-grouping.ts');
const { normalizePhone } = jiti('../../supabase/functions/_shared/qualification-intent.ts');

test('el celular no se pega a la cédula de la línea siguiente', () => {
    const message = 'Jorge Andrade\n0995657852\njorge.andrade@prodeseg.com\n1723223995\nQuito\n11/12/2001 hombre hijo';
    const fields = [{ key: 'full_name' }, { key: 'phone' }, { key: 'email' }, { key: 'national_id' }];
    const values = grouping.extractDeterministicLeadValues(fields, message, (candidate) => Boolean(normalizePhone(candidate, 'EC')));
    assert.equal(values.phone, '0995657852');
    assert.equal(values.email, 'jorge.andrade@prodeseg.com');
    // En una sola línea, separados por comas, también.
    assert.equal(grouping.extractDeterministicLeadValues(fields, 'Jorge, 1723223995, 0995657852', (c) => Boolean(normalizePhone(c, 'EC'))).phone, '0995657852');
    // Ningún candidato válido: el teléfono no se da por resuelto y lo lee el modelo.
    assert.equal(grouping.extractDeterministicLeadValues(fields, 'mi cédula es 1723223995', (c) => Boolean(normalizePhone(c, 'EC'))).phone, undefined);
    // Un número partido con espacios sigue siendo un solo número.
    assert.equal(grouping.extractDeterministicLeadValues(fields, 'cel 099 565 7852', (c) => Boolean(normalizePhone(c, 'EC'))).phone, '099 565 7852');
});

test('el nombre de un dato y la respuesta del cliente no se cortan', () => {
    const label = 'Fecha de nacimiento, género y parentesco de cada persona a asegurar (ej.: 12/03/1985, femenino, cónyuge)';
    assert.ok(grouping.LEAD_FIELD_LABEL_MAX >= label.length);
    const familia = '12/03/1985 femenino cónyuge; 11/12/2001 masculino hijo; 04/05/2004 femenino hija; 23/08/1960 masculino padre; 30/01/1962 femenino madre';
    assert.equal(grouping.parseLeadExtraction(JSON.stringify({ familia: familia.repeat(2) }), ['familia']).familia, familia.repeat(2));
    const runtime = readFileSync(new URL('../../supabase/functions/qualification-runtime-api/index.ts', import.meta.url), 'utf8');
    assert.match(runtime, /LEAD_FIELD_LABEL_MAX\)/, 'el runtime usa el tope compartido para el nombre del dato');
    assert.doesNotMatch(runtime, /leadFieldKey\(field\), 100\)/);
});

test('«Otras formas de decirlo»: un alias no puede nombrar otra opción, y el árbol sin alias valida igual', () => {
    const tree = (aliases) => ({
        config: { enabled: true, maxQuestionsPerConversation: 1 },
        questions: [{ nodeKey: 'tipo', question: '¿Qué seguro busca?', isRoot: true, isRequired: true, answerKind: 'single_choice',
            options: [
                { optionKey: 'vehicular', label: 'Seguro Vehicular', outcome: 'qualify', aliases },
                { optionKey: 'medico', label: 'Seguro Médico', outcome: 'qualify' },
            ] }],
    });
    for (const copy of [jiti('../../supabase/functions/_shared/qualifying-tree.ts'), jiti('../../src/domain/bre/qualifyingTree.ts')]) {
        assert.deepEqual(copy.validateQualifyingTree(tree(['carro', ' auto ', ''])), []);
        assert.match(copy.validateQualifyingTree(tree(['seguro medico'])).join(' '), /ya nombra otra opción/);
        assert.match(copy.validateQualifyingTree(tree(Array.from({ length: 13 }, (_, i) => `alias ${i}`))).join(' '), /máximo 12/);
    }
    const question = tree(['carro', 'auto']).questions[0];
    assert.equal(engine.matchMentionedOptionKey(question, 'busco un seguro para mi carro'), 'vehicular');
    assert.deepEqual(engine.matchQualifyingOptionKeys(question, 'auto'), ['vehicular']);
    assert.equal(engine.matchMentionedOptionKey(tree([]).questions[0], 'busco un seguro para mi carro'), null);
});

test('«no quiero reunión» no es querer agendar, y pedir que un asesor llame sí es pedir una persona', () => {
    for (const message of ['no quiero reunión', 'no quiero reunión, quiero que me envíe una cotización', 'no deseo una cita']) {
        assert.equal(wantsToBook(message), false, message);
    }
    assert.equal(wantsToBook('quiero una reunión'), true);
    for (const message of ['que me llame un asesor', 'prefiero que me llamen', 'que me contacten', 'asesor', 'un asesor',
        'no quiero reunión, quiero que un asesor me envíe la cotización']) {
        assert.equal(classifyGlobalConversationIntent(message), 'human_request', message);
    }
    for (const message of ['no quiero un asesor', 'no necesito que me llamen', 'no quiero hablar con un asesor']) {
        assert.equal(declinesPerson(message), true, message);
    }
});
