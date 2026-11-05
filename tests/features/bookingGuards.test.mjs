import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { BLOCK as ANCHOR_BLOCK, MARKER as ANCHOR_MARKER, patchWorkflow as patchAnchor } from '../../scripts/n8n_booking_anchor_guard_2026-10-28.mjs';
import { BLOCK as SLOT_BLOCK, patchWorkflow as patchSlot } from '../../scripts/n8n_slot_full_guard_2026-10-28.mjs';

// n8n runs Code nodes as async functions, so a node can use `await` at its top level.
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

// Both guards run inside BOT_PARSE_RESPONSE of the `citas` workflow, with n8n's `$` and the raw
// confirmation template in `output`. They are exercised here with simulated nodes.
const confirmation = (iso, hhmm, sede = 'Oficina Bogota') => `✅ Hemos recibido todos sus datos, le agradecemos mucho Ana.\n¡Su cita ha sido agendada con éxito!\nLe esperamos el ${iso} a las ${hhmm} en la sede ${sede}.\nZona horaria: America/Bogota`;
const human = (text) => ({ json: { message: { type: 'human', data: { content: text } } } });
const ai = (text) => ({ json: { message: { type: 'ai', data: { content: text } } } });

const run = (block, output, { current = '', memory = [], rows = [], vars = {} } = {}) => {
    const $ = (name) => {
        if (name === 'Variables') return { first: () => ({ json: { capacity_per_slot: 1, conversation_id: 43, business_timezone: 'America/Bogota', ...vars } }) };
        if (name === 'Message & Date') return { first: () => ({ json: { message: current } }) };
        if (name === 'BOT_LOAD_MEMORY') return { all: () => memory };
        return { all: () => rows.map((json) => ({ json })), first: () => ({ json: {} }) };
    };
    return new Function('$', 'output', `${block}\nreturn output;`)($, output);
};
const ASKED = /¿Confirma que desea su cita/;

test('el parche se aplica al workflow versionado y el nodo sigue siendo JavaScript válido', () => {
    const workflow = JSON.parse(readFileSync(new URL('../../n8n/workflows/citas.json', import.meta.url), 'utf8'));
    for (const patch of [patchSlot, patchAnchor]) {
        const code = patch(structuredClone(workflow)).nodes.find((node) => node.name === 'BOT_PARSE_RESPONSE').parameters.jsCode;
        assert.doesNotThrow(() => new AsyncFunction('$', '$input', '$json', '$items', '$now', code));
    }
});

test('cupo lleno: no se confirma un horario ya ocupado por otra conversación', () => {
    const taken = { status: 'scheduled', appointment_date: '2026-11-04', appointment_time: '15:00:00', agency: 'Bogota', conversation_id: '42' };
    const out = confirmation('2026-11-04', '15:00');
    assert.match(run(SLOT_BLOCK, out, { rows: [taken] }), /Ese horario acaba de completarse/);
    assert.equal(run(SLOT_BLOCK, out, { rows: [] }), out, 'libre');
    assert.equal(run(SLOT_BLOCK, out, { rows: [{ ...taken, conversation_id: '43' }] }), out, 'la misma conversación la maneja el aviso de duplicada');
    assert.equal(run(SLOT_BLOCK, out, { rows: [{ ...taken, appointment_time: '15:15:00' }] }), out, 'otra hora');
    assert.equal(run(SLOT_BLOCK, out, { rows: [{ ...taken, agency: 'Quito' }] }), out, 'otra sede');
    assert.equal(run(SLOT_BLOCK, out, { rows: [{ ...taken, agency: 'Quito Norte' }] }), out, 'Quito Norte no es Bogota');
    assert.equal(run(SLOT_BLOCK, out, { rows: [{ ...taken, status: 'cancelled' }] }), out, 'cancelada');
    assert.equal(run(SLOT_BLOCK, out, { rows: [taken], vars: { capacity_per_slot: 2 } }), out, 'cupo 2 con 1 ocupado');
    assert.match(run(SLOT_BLOCK, out, { rows: [taken, { ...taken, conversation_id: '44' }], vars: { capacity_per_slot: 2 } }), /Ese horario acaba de completarse/);
    assert.equal(run(SLOT_BLOCK, out, { rows: [taken], vars: { capacity_per_slot: 0 } }), out, 'cupo 0 desactiva la comprobación, igual que el SQL');
    assert.equal(run(SLOT_BLOCK, 'Hola, ¿qué fecha prefiere?', { rows: [taken] }), 'Hola, ¿qué fecha prefiere?');
});

test('fecha y hora elegidas: lo que el cliente pidió se confirma sin fricción', () => {
    const out = confirmation('2026-11-04', '15:00');
    assert.equal(run(ANCHOR_BLOCK, out, { current: 'Quiero exactamente el miércoles 4 de noviembre a las 15:00, por favor.' }), out);
    assert.equal(run(ANCHOR_BLOCK, out, { current: 'el 4/11 a las 3 de la tarde' }), out, 'hora de 12 horas con «de la tarde»');
    assert.equal(run(ANCHOR_BLOCK, out, { current: 'miércoles 4 a las 15h' }), out, 'día de la semana + número');
    assert.equal(run(ANCHOR_BLOCK, confirmation('2026-10-30', '10:30'), { current: 'a las 10:30', memory: [ai('📅 Viernes 30/10/2026\n• 10:00\n• 10:15\n• 10:30\n• 10:45')] }), confirmation('2026-10-30', '10:30'), 'solo la hora, el día viene de la lista de un día');
    // Los datos llegan en otro mensaje: la fecha y la hora se leen del mensaje anterior del cliente.
    assert.equal(run(ANCHOR_BLOCK, confirmation('2026-10-29', '10:00'), { current: 'Marta Gil, 0981112233', memory: [ai('¿Me comparte sus datos?'), human('quiero el jueves 29 de octubre a las 10:00')] }), confirmation('2026-10-29', '10:00'));
    assert.equal(run(ANCHOR_BLOCK, confirmation('2026-11-03', '08:15'), { current: 'Prefiero las 08:15, por favor.', memory: [ai('La hora de las 09:00 del martes 3 de noviembre no está disponible. • 08:15 • 08:30 • 09:30')] }), confirmation('2026-11-03', '08:15'));
});

test('fecha relativa: «mañana» se resuelve en la zona horaria del negocio', () => {
    const tomorrow = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' })
        .format(new Date(Date.now() + 86400000));
    const out = confirmation(tomorrow, '09:00');
    assert.equal(run(ANCHOR_BLOCK, out, { current: 'mañana a las 9 de la mañana' }), out);
    const other = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' })
        .format(new Date(Date.now() + 3 * 86400000));
    assert.match(run(ANCHOR_BLOCK, confirmation(other, '09:00'), { current: 'mañana a las 9' }), ASKED);
});

test('otra fecha u hora que la elegida: se pregunta, no se agenda (C02, C06, T01)', () => {
    // C06: pidió el 4/11 15:00 y el modelo confirmó el 28/10 15:00, el primer hueco de la lista.
    const asked = run(ANCHOR_BLOCK, confirmation('2026-10-28', '15:00'), { current: 'Por favor, revisa la alternativa más cercana al miércoles 4 de noviembre a las 15:00 para el seguro educativo.' });
    assert.match(asked, ASKED);
    assert.match(asked, /miércoles 28\/10\/2026 a las 15:00/);
    assert.doesNotMatch(asked, /ha sido agendada/);
    // C02: «sí, revisemos los horarios» tras una lista: no es elegir ninguno.
    assert.match(run(ANCHOR_BLOCK, confirmation('2026-10-29', '10:00'), {
        current: 'Sí, por favor, revisemos los horarios disponibles para coordinar la cita.',
        memory: [ai('Esa fecha no está disponible. Le ofrezco:\n📅 Jueves 29/10/2026\n• 10:00\n• 10:15\n• 10:30\n• 10:45\n• 11:00\n• 11:15\n¿Le funciona alguna?'), human('Quisiera una cita el jueves 5 de noviembre a las 10:00, por favor.')],
    }), ASKED);
    // misma fecha, otra hora
    assert.match(run(ANCHOR_BLOCK, confirmation('2026-11-04', '15:15'), { current: 'el 4 de noviembre a las 15:00' }), ASKED);
    // «no el 28»: lo que pide es el 4
    assert.match(run(ANCHOR_BLOCK, confirmation('2026-10-28', '15:00'), { current: 'pedí el 4 de noviembre a las 15:00, no el 28 de octubre' }), ASKED);
    assert.equal(run(ANCHOR_BLOCK, confirmation('2026-11-04', '15:00'), { current: 'pedí el 4 de noviembre a las 15:00, no el 28 de octubre' }), confirmation('2026-11-04', '15:00'));
});

test('un «sí» a una propuesta concreta del asistente confirma; a una lista, no', () => {
    const proposal = '¿Confirma que desea su cita el miércoles 04/11/2026 a las 15:15?\n\nSi prefiere otra fecha u hora, dígamelo y lo reviso.';
    const out = confirmation('2026-11-04', '15:15');
    assert.equal(run(ANCHOR_BLOCK, out, { current: 'Sí, está correcto', memory: [ai(proposal)] }), out);
    assert.equal(run(ANCHOR_BLOCK, out, { current: 'dale', memory: [ai('Perfecto. Para el miércoles 4 de noviembre a las 15:15, ¿está correcto?')] }), out);
    assert.match(run(ANCHOR_BLOCK, out, { current: 'sí', memory: [ai('Le ofrezco: 📅 Miércoles 04/11/2026\n• 15:00\n• 15:15\n• 15:30\n• 15:45\n¿Cuál prefiere?')] }), ASKED, 'una lista de horas no es una propuesta');
});

// ---- Reuniones: la plantilla trae la hora del cliente y la hora del negocio ----
const meeting = (customerIso, customerTime, teamIso = customerIso, teamTime = customerTime) => `Listo, Valeria Ortiz. Su reunión ha sido registrada correctamente.\n📅 Reunión agendada:\n${customerIso} a las ${customerTime}, hora de Quito, Ecuador\n📅 Para el equipo:\n${teamIso} a las ${teamTime}, hora del negocio\n• Ciudad: Quito`;

test('reuniones: los parches se aplican al workflow versionado y siguen siendo JavaScript válido', async () => {
    const { patchWorkflow } = await import('../../scripts/n8n_booking_guards_reuniones_2026-10-28.mjs');
    const workflow = JSON.parse(readFileSync(new URL('../../n8n/workflows/reuniones.json', import.meta.url), 'utf8'));
    const patched = patchWorkflow(structuredClone(workflow));
    assert.doesNotThrow(() => new AsyncFunction('$', '$input', '$json', '$items', '$now', patched.nodes.find((node) => node.name === 'BOT_PARSE_RESPONSE').parameters.jsCode));
    assert.equal(patchWorkflow(structuredClone(patched)).nodes.find((node) => node.name === 'BOT_PARSE_RESPONSE').parameters.jsCode,
        patched.nodes.find((node) => node.name === 'BOT_PARSE_RESPONSE').parameters.jsCode, 'idempotente');
});

test('reuniones: cupo por fecha y hora del negocio, sin sede', async () => {
    const { SLOT_BLOCK: slot } = await import('../../scripts/n8n_booking_guards_reuniones_2026-10-28.mjs');
    // Cliente en Quito 09:00 = negocio en Madrid 16:00: el cupo se mira con la hora del negocio.
    const out = meeting('2026-11-04', '09:00', '2026-11-04', '16:00');
    const taken = { status: 'scheduled', appointment_date: '2026-11-04', appointment_time: '16:00:00', agency: null, conversation_id: '42' };
    assert.match(run(slot, out, { rows: [taken], vars: { capacity_per_slot: 1 } }), /Ese horario acaba de completarse/);
    assert.equal(run(slot, out, { rows: [{ ...taken, appointment_time: '09:00:00' }] }), out, 'la hora del cliente no es la guardada');
    assert.equal(run(slot, out, { rows: [taken], vars: { capacity_per_slot: 3 } }), out, 'cupo 3 con 1 ocupado');
    assert.equal(run(slot, out, { rows: [{ ...taken, conversation_id: '43' }] }), out, 'la misma conversación');
    assert.equal(run(slot, 'Hola, ¿qué día prefiere?', { rows: [taken] }), 'Hola, ¿qué día prefiere?');
});

test('reuniones: la reunión solo se registra en lo que el cliente eligió (caso real VISIT360)', async () => {
    const { ANCHOR_BLOCK: anchor } = await import('../../scripts/n8n_booking_guards_reuniones_2026-10-28.mjs');
    const registered = meeting('2026-10-29', '10:00');
    // El cliente pidió el jueves 5 de noviembre y la reunión salió el 29/10.
    const asked = run(anchor, registered, { current: 'Sí, por favor', memory: [ai('El jueves 5 de noviembre no está disponible. Le puedo confirmar la reunión para el jueves 29 de octubre.'), human('Quisiera una reunión el jueves 5 de noviembre a las 10:00')] });
    assert.match(asked, /¿Confirma que desea su reunión el jueves 29\/10\/2026 a las 10:00\?/);
    assert.doesNotMatch(asked, /Reunión agendada/);
    assert.equal(run(anchor, registered, { current: 'Quiero el jueves 29 de octubre a las 10:00, por favor.' }), registered);
    assert.equal(run(anchor, registered, { current: 'Sí, está correcto', memory: [ai('¿Confirma que desea su reunión el jueves 29/10/2026 a las 10:00?\n\nSi prefiere otra fecha u hora, dígamelo y lo reviso.')] }), registered);
});

test('lo que no es una confirmación de cita, o falla, queda intacto', () => {
    const plain = '¿En qué fecha le gustaría agendar?';
    assert.equal(run(ANCHOR_BLOCK, plain, { current: 'hola' }), plain);
    const other = '✅ Su cita ha sido agendada con éxito. Le esperamos pronto.';
    assert.equal(run(ANCHOR_BLOCK, other, { current: 'hola' }), other, 'plantilla distinta: no se toca');
    const out = confirmation('2026-11-04', '15:00');
    assert.equal(new Function('$', 'output', `${ANCHOR_BLOCK}\nreturn output;`)(() => { throw new Error('boom'); }, out), out);
    assert.ok(ANCHOR_MARKER.length > 0);
});
