// 2026-10-14: free slots are computed in code; the model invented a conflict at
// 12:00 with only 10:00 and 11:00 booked (Prodeseg Test, conversation 41).
import assert from 'node:assert/strict';
import test from 'node:test';
import createJiti from 'jiti';

const { computeFreeSlots } = createJiti(import.meta.url)('../../supabase/functions/_shared/agenda-slots.ts');
const weekdays = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday']
    .map((day) => ({ day, enabled: true, startTime: '09:00', endTime: '17:00' }))
    .concat(['saturday', 'sunday'].map((day) => ({ day, enabled: false, startTime: '09:00', endTime: '17:00' })));
const base = { timezone: 'America/Guayaquil', intervalMinutes: 30, durationMinutes: 15, capacity: 1, weeklyHours: weekdays };

test('las horas reservadas salen de la lista y las demás quedan libres', () => {
    const days = computeFreeSlots({ ...base, now: new Date('2026-10-14T12:00:00Z'), // 07:00 en Quito, miércoles
        booked: [{ date: '2026-10-15', time: '10:00:00' }, { date: '2026-10-15', time: '11:00:00' }] });
    assert.equal(days[0].label, 'miércoles 14/10/2026');
    const thursday = days.find((day) => day.date === '2026-10-15');
    assert.equal(thursday.label, 'jueves 15/10/2026');
    assert.ok(thursday.slots.includes('12:00'), '12:00 está libre');
    assert.ok(!thursday.slots.includes('10:00') && !thursday.slots.includes('11:00'));
    assert.equal(thursday.slots.at(-1), '16:30', 'último inicio que cabe antes del cierre');
    assert.ok(days.every((day) => !/sábado|domingo/.test(day.label)), 'días cerrados no aparecen');
});

test('hoy solo ofrece horas con margen y respeta capacidad y solapes', () => {
    const today = computeFreeSlots({ ...base, now: new Date('2026-10-14T19:10:00Z'), booked: [] }); // 14:10 en Quito
    assert.equal(today[0].slots[0], '15:30', 'margen de 60 minutos');
    const long = computeFreeSlots({ ...base, durationMinutes: 60, now: new Date('2026-10-14T12:00:00Z'),
        booked: [{ date: '2026-10-15', time: '10:00' }] });
    const thursday = long.find((day) => day.date === '2026-10-15').slots;
    assert.ok(!thursday.includes('09:30') && !thursday.includes('10:30'), 'una reunión de 60 min bloquea los solapes');
    const shared = computeFreeSlots({ ...base, capacity: 2, now: new Date('2026-10-14T12:00:00Z'),
        booked: [{ date: '2026-10-15', time: '10:00' }] });
    assert.ok(shared.find((day) => day.date === '2026-10-15').slots.includes('10:00'), 'cupo 2: sigue libre');
});

// 2026-10-28: el asistente solo conocía los seis primeros días abiertos y rechazaba cualquier fecha
// posterior aunque el día estuviera vacío («el jueves 12 de noviembre» con hoy 28/10).
const { renderAvailabilityWindow } = createJiti(import.meta.url)('../../supabase/functions/_shared/agenda-slots.ts');

test('la ventana de 30 días cubre fechas que la lista corta de seis días no alcanza', () => {
    const now = new Date('2026-10-28T15:00:00Z'); // miércoles 10:00 en Quito
    const short = computeFreeSlots({ ...base, now, booked: [] });
    const window = computeFreeSlots({ ...base, now, booked: [], horizonDays: 30, maxDays: 30 });
    assert.equal(short.length, 6);
    assert.ok(!short.some((day) => day.date === '2026-11-12'), 'el 12/11 no está en la lista corta');
    const thursday = window.find((day) => day.date === '2026-11-12');
    assert.ok(thursday && thursday.slots.includes('10:00'), 'el 12/11 a las 10:00 sí está libre en la ventana');
    assert.ok(window.length > 18 && window.every((day) => day.date <= '2026-11-27'), '30 días naturales, solo días abiertos');
    assert.ok(window.every((day) => !/sábado|domingo/.test(day.label)));
});

test('la ventana respeta cupos ocupados y se resume en rangos', () => {
    const now = new Date('2026-10-28T15:00:00Z');
    const window = computeFreeSlots({ ...base, now, horizonDays: 30, maxDays: 30,
        booked: [{ date: '2026-11-12', time: '10:00:00' }, { date: '2026-11-12', time: '15:30:00' }] });
    const text = renderAvailabilityWindow(window, 30);
    assert.match(text, /- jueves 12\/11\/2026: 09:00–09:30, 10:30–15:00, 16:00–16:30/);
    assert.match(text, /- viernes 13\/11\/2026: 09:00–16:30/);
    assert.equal(text.split('\n').length, window.length, 'una línea por día');
    assert.ok(text.length < 2500, 'cabe en el prompt: ' + text.length);
    assert.equal(renderAvailabilityWindow([{ date: '2026-11-12', label: 'jueves 12/11/2026', slots: ['10:00'] }], 30), '- jueves 12/11/2026: 10:00');
});

// Van con esta prueba para no alargar la lista de package.json.
await import("./branchQuestions.test.mjs");
