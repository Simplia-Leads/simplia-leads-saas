// El mapa de la conversación (docs/qualification/MAPA_DE_LA_CONVERSACION.md): cada etapa × cada tipo de
// mensaje × cada negocio, sin modelo y sin costo.
//
// Existe porque los huecos de 2026-11-05 no estaban en ninguna prueba: nadie había escrito «hola» en la
// Pregunta 2 de PRODESEG, y elegía Seguro de Hogar. Si una combinación no tiene decisión en la tabla, la
// prueba falla: no se puede agregar una etapa o un tipo de mensaje sin decidir qué pasa.
import assert from 'node:assert/strict';
import test from 'node:test';
import createJiti from 'jiti';
import { FLOWS, createConversation, enumerateRoutes, loadFixtures, models } from './simulator.mjs';

const jiti = createJiti(import.meta.url);
const { classifyVisitorMessage } = jiti('../../supabase/functions/_shared/visitor-message.ts');
const { classifyGlobalConversationIntent, looksLikeConfusion, wantsToBook, wantsToDeclineField } = jiti('../../supabase/functions/_shared/qualification-intent.ts');
const { matchQualifyingOptionKeys } = jiti('../../supabase/functions/_shared/qualifying-runtime.ts');

/** Tipo de mensaje → frases reales, y cómo se comprueba que la frase de verdad es de ese tipo. */
const MESSAGES = {
    greeting: { samples: ['hola', 'buenas tardes', 'hola que tal', 'Holaaa'], is: (text) => classifyVisitorMessage(text) === 'greeting' },
    acknowledgement: { samples: ['gracias', 'ok', '👍', 'listo gracias', 'perfecto muchas gracias', 'de acuerdo', 'ok gracias por la información'], is: (text) => classifyVisitorMessage(text) === 'acknowledgement' },
    declines_person: { samples: ['no quiero un asesor', 'no necesito hablar con nadie', 'prefiero seguir por aquí'], is: (text) => classifyVisitorMessage(text) === 'declines_person' },
    no_interest: { samples: ['no me interesa', 'no gracias', 'solo preguntaba', 'ya no quiero nada', 'la verdad no me interesa, gracias'], is: (text) => classifyVisitorMessage(text) === 'no_interest' },
    postpone: { samples: ['después', 'lo voy a pensar', 'más tarde', 'hasta luego', 'te escribo luego'], is: (text) => classifyVisitorMessage(text) === 'postpone' },
    objection: { samples: ['está muy caro', 'no tengo presupuesto'], is: (text) => classifyVisitorMessage(text) === 'objection' },
    data_ahead: { samples: ['Ana Pérez', 'me llamo Ana', '0991234567', 'ana@correo.com', 'el martes a las 10'], is: (text) => classifyVisitorMessage(text) === 'data_ahead' },
    manage_booking: { samples: ['quiero cancelar mi cita', 'quiero cambiar la hora', 'necesito reagendar', 'cancelar'], is: (text) => classifyVisitorMessage(text) === 'manage_booking' },
    booking: { samples: ['quiero agendar', 'quisiera una cita'], is: (text) => wantsToBook(text) },
    doubt: { samples: ['tengo dudas', 'necesito ayuda'], is: (text) => classifyGlobalConversationIntent(text) === 'human_doubt' && !looksLikeConfusion(text) },
    complaint: { samples: ['esto no sirve para nada', 'pésimo servicio'], is: (text) => classifyGlobalConversationIntent(text) === 'human_doubt' },
    confusion: { samples: ['no entiendo'], is: (text) => looksLikeConfusion(text) },
    person: { samples: ['quiero hablar con una persona', 'persona', 'pásame con un asesor'], is: (text) => classifyGlobalConversationIntent(text) === 'human_request' },
    question: { samples: ['¿cuánto cuesta?', '¿atienden los sábados?'], is: (text) => classifyVisitorMessage(text) !== 'greeting' && /[?¿]/.test(text) },
    senseless: { samples: ['asdfgh'], is: (text) => classifyVisitorMessage(text) === 'other' },
};

// El mismo mensaje a veces es otra cosa en esa etapa: «después» frente a un dato es no darlo.
const declinesField = (message) => wantsToDeclineField(message);

// Lo que debe ocurrir sin cambiar nada de lo ya respondido.
const stays = (action, extra = {}) => ({ action, stays: true, ...extra });
const notAnAnswer = (messageKind) => ({ action: 'clarify', stays: true, messageKind, noAttempt: true });
const offAfterBooking = { action: 'disabled', stays: true, reason: 'booked' };

/** Etapa → tipo de mensaje → decisión. Una celda que falte hace fallar la prueba. */
const MAP = {
    // Una pregunta con opciones, ya mostrada.
    question: {
        greeting: notAnAnswer('greeting'),
        acknowledgement: notAnAnswer('acknowledgement'),
        declines_person: notAnAnswer('declines_person'),
        no_interest: stays('declined_interest'),
        postpone: stays('postponed'),
        objection: stays('answer_catalog'),
        data_ahead: notAnAnswer('data_ahead'),
        manage_booking: stays('no_booking_to_manage'),
        booking: { action: 'clarify', stays: true, noted: true, noAttempt: true },
        doubt: stays('offer_handoff'),
        complaint: stays('offer_handoff'),
        confusion: stays('explain_question'),
        person: { action: 'handoff', handoffReason: 'human_request' },
        question: stays('answer_catalog'),
        senseless: { action: 'clarify', stays: true, attempts: 1 },
    },
    // Una pregunta abierta: cualquier texto con contenido es la respuesta.
    free_text: {
        greeting: notAnAnswer('greeting'),
        acknowledgement: notAnAnswer('acknowledgement'),
        declines_person: notAnAnswer('declines_person'),
        no_interest: stays('declined_interest'),
        postpone: stays('postponed'),
        objection: { answered: true },
        data_ahead: { answered: true },
        manage_booking: stays('no_booking_to_manage'),
        booking: notAnAnswer('booking'),
        doubt: stays('offer_handoff'),
        complaint: stays('offer_handoff'),
        confusion: stays('explain_question'),
        person: { action: 'handoff', handoffReason: 'human_request' },
        question: stays('answer_catalog'),
        senseless: { answered: true },
    },
    // Preguntas terminadas y faltan datos del cliente.
    data: {
        greeting: stays('ask_field', { messageKind: 'greeting' }),
        acknowledgement: stays('ask_field', { messageKind: 'acknowledgement' }),
        declines_person: stays('ask_field', { messageKind: 'declines_person' }),
        no_interest: (message) => (declinesField(message) ? stays('ask_field') : stays('declined_interest')),
        postpone: (message) => (declinesField(message) ? stays('ask_field') : stays('postponed')),
        objection: stays('answer_catalog'),
        data_ahead: stays('ask_field'),
        manage_booking: stays('no_booking_to_manage'),
        booking: stays('ask_field', { messageKind: 'booking' }),
        doubt: stays('offer_handoff'),
        complaint: stays('offer_handoff'),
        confusion: stays('offer_handoff'),
        person: { action: 'handoff', handoffReason: 'human_request' },
        question: stays('answer_catalog'),
        senseless: stays('ask_field'),
    },
    // Pidió una persona: sigue atendido, y sus palabras pueden retomar.
    handoff: {
        greeting: stays('answer_catalog'),
        acknowledgement: stays('answer_catalog'),
        declines_person: { resumes: true },
        no_interest: stays('declined_interest'),
        postpone: stays('postponed'),
        objection: stays('answer_catalog'),
        data_ahead: stays('answer_catalog'),
        manage_booking: stays('no_booking_to_manage'),
        booking: { resumes: true },
        doubt: stays('answer_catalog'),
        complaint: stays('answer_catalog'),
        confusion: stays('answer_catalog'),
        person: stays('handoff_pending'),
        question: stays('answer_catalog'),
        senseless: stays('answer_catalog'),
    },
    // Eligió una opción que descarta: no queda sin salida.
    disqualified: {
        greeting: stays('answer_catalog'),
        acknowledgement: stays('answer_catalog'),
        declines_person: stays('answer_catalog'),
        no_interest: stays('declined_interest'),
        postpone: stays('postponed'),
        objection: stays('answer_catalog'),
        data_ahead: stays('answer_catalog'),
        manage_booking: stays('no_booking_to_manage'),
        booking: { neverPromises: true },
        doubt: stays('offer_handoff'),
        complaint: stays('offer_handoff'),
        confusion: stays('offer_handoff'),
        person: { action: 'handoff', handoffReason: 'human_request' },
        question: stays('answer_catalog'),
        senseless: stays('answer_catalog'),
    },
    // Ya reservó: lo que sigue es del asistente normal, salvo otra reserva o pedir una persona.
    booked: {
        greeting: offAfterBooking,
        acknowledgement: offAfterBooking,
        declines_person: offAfterBooking,
        no_interest: offAfterBooking,
        postpone: offAfterBooking,
        objection: offAfterBooking,
        data_ahead: offAfterBooking,
        manage_booking: offAfterBooking,
        booking: { opensRequest: true },
        doubt: stays('offer_handoff'),
        complaint: stays('offer_handoff'),
        confusion: stays('offer_handoff'),
        person: { action: 'handoff', handoffReason: 'human_request' },
        question: offAfterBooking,
        senseless: offAfterBooking,
    },
};

const pass = (node) => (node.answerKind === 'free_text' ? 'Mil dólares aproximadamente' : null);

/** Lleva una conversación nueva hasta esa etapa, con las respuestas del propio negocio. Null si no existe. */
const STAGES = {
    question: async (fixture, flow, model) => {
        const conversation = createConversation({ fixture, flow, model });
        const root = fixture.tree.questions.find((item) => item.isRoot);
        if (!fixture.tree.config.enabled || !root) return null;
        await conversation.send('Quiero empezar con esto');
        if (root.answerKind !== 'free_text') return { conversation };
        const next = fixture.tree.questions.find((item) => item.nodeKey === root.nextQuestionKey);
        if (!next || next.answerKind === 'free_text') return null;
        await conversation.send(pass(root));
        return { conversation };
    },
    free_text: async (fixture, flow, model) => {
        if (!fixture.tree.config.enabled) return null;
        for (const route of enumerateRoutes(fixture.tree)) {
            const at = route.steps.findIndex((step) => step.node.answerKind === 'free_text');
            if (at === -1) continue;
            const conversation = createConversation({ fixture, flow, model });
            await conversation.send('Quiero empezar con esto');
            for (const step of route.steps.slice(0, at)) await conversation.send(step.answer.label);
            assert.equal(conversation.request.state.nodeKey, route.steps[at].node.nodeKey, fixture.slug);
            return { conversation };
        }
        return null;
    },
    data: async (fixture, flow, model) => {
        if (!(fixture.leadFields ?? []).some((field) => field.enabled === true)) return null;
        const conversation = createConversation({ fixture, flow, model });
        if (!fixture.tree.config.enabled || !fixture.tree.questions.length) {
            await conversation.send('quiero agendar');
            return conversation.request.status === 'bypass' ? { conversation } : null;
        }
        const route = enumerateRoutes(fixture.tree).find((item) => item.end === 'qualify');
        if (!route) return null;
        await conversation.send('Quiero empezar con esto');
        for (const step of route.steps) await conversation.send(step.answer ? step.answer.label : pass(step.node));
        return conversation.request.status === 'qualified' ? { conversation } : null;
    },
    handoff: async (fixture, flow, model) => {
        const conversation = createConversation({ fixture, flow, model });
        await conversation.send('quiero hablar con una persona');
        return { conversation };
    },
    disqualified: async (fixture, flow, model) => {
        if (!fixture.tree.config.enabled) return null;
        const route = enumerateRoutes(fixture.tree).find((item) => item.end === 'disqualify' && item.steps.every((step) => step.answer));
        if (!route) return null;
        const conversation = createConversation({ fixture, flow, model });
        await conversation.send('Quiero empezar con esto');
        for (const step of route.steps) await conversation.send(step.answer.label);
        return conversation.request.status === 'disqualified' ? { conversation } : null;
    },
    booked: async (fixture, flow, model) => {
        const reached = await STAGES.data(fixture, flow, model);
        if (!reached) return null;
        reached.conversation.book();
        return reached;
    },
};

const snapshot = (conversation) => JSON.stringify({ path: conversation.request.state?.path ?? [],
    captures: conversation.request.state?.captures ?? {}, nodeKey: conversation.request.state?.nodeKey ?? null,
    status: conversation.request.status });

test('el mapa tiene una decisión para cada etapa y cada tipo de mensaje', () => {
    for (const [stage, cells] of Object.entries(MAP)) {
        assert.ok(STAGES[stage], `La etapa ${stage} no tiene cómo alcanzarse`);
        for (const kind of Object.keys(MESSAGES)) assert.ok(cells[kind], `Falta decidir: ${stage} × ${kind}`);
        for (const kind of Object.keys(cells)) assert.ok(MESSAGES[kind], `Tipo desconocido en ${stage}: ${kind}`);
    }
    for (const stage of Object.keys(STAGES)) assert.ok(MAP[stage], `Falta la etapa en el mapa: ${stage}`);
});

test('cada frase de la tabla es de verdad de su tipo', () => {
    for (const [kind, { samples, is }] of Object.entries(MESSAGES)) {
        for (const message of samples) assert.ok(is(message), `«${message}» no se reconoce como ${kind}`);
    }
});

// Una frase igual a una opción configurada es la respuesta a esa opción, y eso ya tiene su propia prueba.
const isOwnOption = (fixture, message) => fixture.tree.questions.some((question) => question.options
    .some((option) => option.label.toLowerCase() === message.toLowerCase()));

const verdict = (cell, message) => (typeof cell === 'function' ? cell(message) : cell);

for (const flow of FLOWS) {
    for (const fixture of loadFixtures()) {
        for (const [stage, reach] of Object.entries(STAGES)) {
            for (const [kind, { samples }] of Object.entries(MESSAGES)) {
                test(`${flow} · ${fixture.slug} · ${stage} × ${kind}`, async (t) => {
                    // Solo lo que de verdad no se puede decidir sin leerlo llega al modelo.
                    const model = kind === 'senseless' ? models.undecided : models.none;
                    if (!await reach(fixture, flow, model)) return t.skip('este negocio no tiene esa etapa');
                    for (const message of samples) {
                        if (isOwnOption(fixture, message)) continue;
                        const { conversation } = await reach(fixture, flow, model);
                        // Lo que se revisa después de las opciones: «quiero agendar» elige «Quiero agendar una cita» si existe.
                        const active = fixture.tree.questions.find((item) => item.nodeKey === conversation.request.state?.nodeKey);
                        if (stage === 'question' && ['booking', 'data_ahead', 'objection'].includes(kind)
                            && active && matchQualifyingOptionKeys(active, message).length) continue;
                        const before = snapshot(conversation);
                        const beforeNode = conversation.request.state?.nodeKey ?? null;
                        const after = await conversation.send(message);
                        const expected = verdict(MAP[stage][kind], message);
                        const where = `${stage} × ${kind}: «${message}»`;
                        // Con sedes en las preguntas, dónde están y a qué hora atienden se responde sin modelo.
                        const knownBranches = expected.action === 'answer_catalog' && after.action === 'location_info'
                            && fixture.tree.questions.some((question) => question.options.some((option) => option.location));
                        if (expected.action && !knownBranches) assert.equal(after.action, expected.action, where);
                        if (expected.stays) assert.equal(snapshot(conversation), before, `${where} no debe cambiar nada`);
                        if (expected.messageKind) assert.equal(after.messageKind, expected.messageKind, where);
                        if (expected.noted) assert.equal(after.noted, true, where);
                        if (expected.noAttempt) assert.equal(conversation.request.state.attempts, 0, `${where} no gasta intentos`);
                        if (expected.attempts) assert.equal(conversation.request.state.attempts, expected.attempts, where);
                        if (expected.handoffReason) assert.equal(after.handoffReason, expected.handoffReason, where);
                        if (expected.answered) assert.notEqual(conversation.request.state?.nodeKey ?? null, beforeNode, `${where} es la respuesta`);
                        if (expected.resumes) assert.notEqual(after.action, 'handoff', where);
                        if (expected.reason) assert.equal(after.reason, expected.reason, where);
                        if (expected.opensRequest) assert.notEqual(conversation.request.status, 'reserved', where);
                        if (expected.neverPromises) assert.notEqual(after.action, 'booking_unreachable', `${where}: nadie fue avisado`);
                        if (after.direct) {
                            assert.ok(after.text?.trim(), `${where} no puede quedar sin respuesta`);
                            assert.doesNotMatch(after.text, /\[nombre\]|undefined|null/, where);
                        }
                    }
                });
            }
        }
    }
}

// Palabras de todos los días: ninguna elige una opción de ningún negocio por parecerse a ella. Se ponen a
// prueba contra cada opción de cada árbol, también los de negocios que todavía no existen en esta lista.
// No están a propósito: «uno» y «primero» son la opción 1, «todo» son todas, «vidas» es el plural de «vida»
// y «persona» tiene la misma raíz que «Personales» (a secas ya pide una persona antes de llegar aquí).
const EVERYDAY_WORDS = `hola hora ahora cosa otra otro una gracias listo bueno buena bien mal casa carta corta corto
costo cuesta cuando donde quien quiero mejor luego nunca siempre tarde media medio mañana noche ayer hoy lunes martes
jueves viernes pago pagar plata precio caro barato dato datos nombre numero correo telefono ciudad calle vivo trabajo
hijo hija mama papa esposa esposo familia amigo gente nadie alguien nada algo poco mucho muy mas menos tengo tiene
puedo puede quiere necesito busco ayuda favor claro dale vale sigo sigue voy vamos ver mira dime digo dijo sabe saber
nose creo pienso gusto tema caso parte lado vez dia semana mes ano tiempo rato momento luz agua aire fuego tierra
suerte fuerte muerte verde blanco negro norte centro carro auto moto viaje salud video visita hospital
medicina clinica doctor dinero costos valor oferta empresa negocio cliente usted ustedes
mensaje llamada llamar escribir responder contestar pregunta respuesta opcion opciones ultimo siguiente`
    .split(/\s+/);

test('las palabras de todos los días no eligen una opción de ningún negocio', () => {
    const wrong = [];
    for (const fixture of loadFixtures()) {
        for (const question of fixture.tree.questions) {
            if (question.answerKind === 'free_text') continue;
            for (const word of EVERYDAY_WORDS) {
                // Una opción que contiene esa misma palabra sí responde: «familia» → «Para mí y mi familia». También
                // la que el negocio declaró en «Otras formas de decirlo» («carro» para «Seguro Vehicular»).
                const keys = matchQualifyingOptionKeys(question, word).filter((key) => {
                    const option = question.options.find((item) => item.optionKey === key);
                    return ![option.label, ...(option.aliases ?? [])].some((name) => name
                        .normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z0-9]+/).includes(word));
                });
                if (keys.length) wrong.push(`${fixture.slug}/${question.nodeKey}: «${word}» → ${keys.join(',')}`);
            }
        }
    }
    assert.deepEqual(wrong, []);
});
