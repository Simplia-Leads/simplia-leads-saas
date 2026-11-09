import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import createJiti from 'jiti';
import { MARKER, patchWorkflow } from '../../scripts/n8n_availability_window_2026-10-28.mjs';

// 2026-10-28: el asistente solo aceptaba los seis primeros días abiertos. Ahora el motor devuelve una
// ventana de 30 días y `BOT_BUILD_REQUEST` la usa para decidir si el día y la hora pedidos están libres.
const { computeFreeSlots } = createJiti(import.meta.url)('../../supabase/functions/_shared/agenda-slots.ts');
const weekdays = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday']
    .map((day) => ({ day, enabled: true, startTime: '09:00', endTime: '17:00' }))
    .concat(['saturday', 'sunday'].map((day) => ({ day, enabled: false, startTime: '09:00', endTime: '17:00' })));
const TZ = 'America/Bogota';
const options = { timezone: TZ, intervalMinutes: 30, durationMinutes: 30, capacity: 1, weeklyHours: weekdays, booked: [], now: new Date() };
const shortDays = computeFreeSlots(options);
const windowDays = computeFreeSlots({ ...options, horizonDays: 30, maxDays: 30 });

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const NAMES = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const addDays = (iso, days) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + days, 12)).toISOString().slice(0, 10); };
const today = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
const human = (iso) => { const [y, m, d] = iso.split('-').map(Number); return { day: d, month: m, name: NAMES[new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay()], monthName: MONTHS[m - 1] }; };
// Primer día abierto a 14 días o más: fuera de la lista corta, dentro de la ventana.
const far = windowDays.find((day) => day.date >= addDays(today, 14));
const farHuman = human(far.date);

// Se evalúa el trozo REAL del nodo (de `slotFold` a `slotResolve`), con el resto del contexto simulado.
const helpersFrom = (source, days) => {
    const start = source.indexOf('const slotFold =');
    const end = source.indexOf('// En reuniones la hora la escribe el cliente');
    assert.ok(start > 0 && end > start, 'no se encontró el bloque de ayudas del resolutor');
    return new Function('runtime', 'freeSlotDays', 'slotWindowDays', 'slotWindowSize',
        `${source.slice(start, end)}\nreturn { slotResolve, slotPick, slotNearest };`)(
        { freeSlots: { timezone: TZ } }, shortDays, days, 30);
};
const buildSource = (name) => {
    const workflow = JSON.parse(readFileSync(new URL(`../../n8n/workflows/${name}.json`, import.meta.url), 'utf8'));
    return patchWorkflow(structuredClone(workflow)).nodes.find((node) => node.name === 'BOT_BUILD_REQUEST').parameters.jsCode;
};

for (const name of ['citas', 'reuniones']) {
    test(`${name}: el parche se aplica una sola vez y el nodo sigue siendo JavaScript válido`, () => {
        const source = buildSource(name);
        assert.ok(source.includes(MARKER));
        assert.doesNotThrow(() => new Function('$', '$input', '$json', '$items', '$now', source));
        const workflow = JSON.parse(readFileSync(new URL(`../../n8n/workflows/${name}.json`, import.meta.url), 'utf8'));
        const again = patchWorkflow(patchWorkflow(structuredClone(workflow)));
        assert.equal(again.nodes.find((n) => n.name === 'BOT_BUILD_REQUEST').parameters.jsCode, source, 'idempotente');
    });
}

test('la fecha pedida fuera de la lista corta se resuelve dentro de la ventana', () => {
    assert.ok(!shortDays.some((day) => day.date === far.date), 'precondición: el día está fuera de la lista corta');
    const { slotResolve, slotPick } = helpersFrom(buildSource('citas'), windowDays);
    for (const text of [
        `quiero el ${farHuman.name} ${farHuman.day} de ${farHuman.monthName} a las 10:00`,
        `el ${farHuman.day} de ${farHuman.monthName} a las 10:00`,
        `${farHuman.name} ${farHuman.day} a las 10:00`,
        `el ${String(farHuman.day).padStart(2, '0')}/${String(farHuman.month).padStart(2, '0')} a las 10:00`,
    ]) {
        const choice = slotResolve(text, '');
        assert.ok(choice, `se resuelve: ${text}`);
        assert.equal(choice.day.date, far.date, `día correcto: ${text}`);
        assert.equal(slotPick(choice.day, choice.time).free, '10:00', `10:00 libre: ${text}`);
    }
});

test('«jueves» a secas sigue siendo el próximo jueves, no uno lejano', () => {
    const { slotResolve } = helpersFrom(buildSource('citas'), windowDays);
    const choice = slotResolve('el jueves a las 10:00', '');
    const firstThursday = windowDays.find((day) => human(day.date).name === 'jueves');
    assert.equal(choice.day.date, firstThursday.date);
});

test('una hora ocupada de un día lejano se detecta y ofrece las más cercanas', () => {
    const busy = computeFreeSlots({ ...options, horizonDays: 30, maxDays: 30, booked: [{ date: far.date, time: '10:00:00' }] });
    const { slotResolve, slotPick, slotNearest } = helpersFrom(buildSource('citas'), busy);
    const choice = slotResolve(`el ${farHuman.day} de ${farHuman.monthName} a las 10:00`, '');
    const pick = slotPick(choice.day, choice.time);
    assert.equal(pick.free, '', '10:00 ocupada');
    assert.deepEqual(slotNearest(choice.day, pick.asked), ['09:00', '09:30', '10:30', '11:00'], 'las 4 más cercanas a las 10:00, ordenadas');
});

test('solo la hora: manda la única fecha concreta del mensaje anterior, no el primer día de la semana (C24)', () => {
    const { slotResolve } = helpersFrom(buildSource('citas'), windowDays);
    const context = `Para el ${farHuman.name} ${farHuman.day} de ${farHuman.monthName} de ${far.date.slice(0, 4)} a las 10:00 no está disponible. Le puedo ofrecer estas opciones para ese mismo día: 09:15, 09:30, 10:30.`;
    const choice = slotResolve('entonces me gustaría la cita a las 10:30', context);
    assert.equal(choice.day.date, far.date, 'el día de la conversación, no el primer ' + farHuman.name + ' de la ventana');
    // Con una lista de varios días no hay una fecha única: se conserva la regla de un solo día de la semana.
    // El nombre y el año salen de la fecha real: con «miércoles» y «2026» fijos, la lista nombraba dos veces el mismo día
    // cuando el primer día abierto no era miércoles, y el resolvedor elegía con razón el único miércoles (falso rojo del 2026-11-09).
    const first = human(shortDays[0].date);
    const list = `📅 ${first.name} ${first.day}/${String(first.month).padStart(2, '0')}/${shortDays[0].date.slice(0, 4)} • 09:00 📅 ${shortDays[1].label} • 09:00`;
    assert.equal(slotResolve('a las 10:30', list), null, 'dos días en la lista y ningún día en el mensaje: no se adivina');
});

test('más allá de 30 días y días cerrados reciben su propia respuesta', () => {
    const { slotResolve } = helpersFrom(buildSource('citas'), windowDays);
    const beyond = human(addDays(today, 45));
    const choiceBeyond = slotResolve(`el ${beyond.day} de ${beyond.monthName} a las 10:00`, '');
    assert.equal(choiceBeyond.day.beyondWindow, true);
    assert.deepEqual(choiceBeyond.day.slots, []);
    const saturday = [...Array(14).keys()].map((n) => addDays(today, n + 3)).find((iso) => human(iso).name === 'sábado');
    const closed = human(saturday);
    const choiceClosed = slotResolve(`el ${closed.day} de ${closed.monthName} a las 10:00`, '');
    assert.equal(choiceClosed.day.beyondWindow, false, 'un sábado dentro de la ventana está cerrado, no «muy adelante»');
    assert.deepEqual(choiceClosed.day.slots, []);
});

test('el texto del modelo declara la ventana y deja de ordenar «solo estas horas»', () => {
    const source = buildSource('reuniones');
    assert.match(source, /DISPONIBILIDAD DE LOS PRÓXIMOS/);
    assert.match(source, /primeras opciones para OFRECER/);
    assert.doesNotMatch(source, /Solo puedes ofrecer y aceptar estas horas/);
    assert.match(source, /  freeSlotsLine,\n  windowLine,/);
});
