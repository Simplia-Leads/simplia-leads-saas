/**
 * Paridad entre las TRES implementaciones del horario de atención.
 *
 * La misma regla ("¿está el bot disponible en este instante?") está escrita tres
 * veces, porque cada consumidor la necesita en su propio runtime:
 *
 *   1. n8n, nodo Code `activation schedule` — decide si el bot contesta un
 *      mensaje entrante (N8N_WORKFLOW.md §9.1).
 *   2. El navegador, `computeServiceHoursLiveStatus()` — pinta el "ahora mismo
 *      son las HH:MM, el asistente está/no está respondiendo" de Asistente de Ventas.
 *   3. Postgres, `public.service_hours_open_at()` — filtra dentro de
 *      `claim_due_followups()`, porque el módulo Campañas tiene que descartar
 *      negocios fuera de horario DENTRO de la consulta, no después.
 *
 * Que diverjan es un fallo silencioso: la UI diría una cosa y el bot haría otra.
 * Ya pasó una vez (N8N_WORKFLOW.md §9.1: el bot se quedó callado a las 18:01
 * porque leía las columnas viejas mientras la UI mostraba el horario nuevo).
 *
 * Los valores de `sqlResult` NO son inventados: son la salida literal de
 * `public.service_hours_open_at()` ejecutada contra la base de producción el
 * 2026-08-05 con exactamente esta configuración y estos instantes. Para
 * regenerarlos, ver docs/campaigns/CAMPANAS_DE_SEGUIMIENTO.md.
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { computeServiceHoursLiveStatus } = jiti("../../src/features/sales-assistant/domain/botSettings.ts");

const test = (name, fn) => {
    try {
        fn();
        console.log(`ok - ${name}`);
    } catch (error) {
        console.error(`not ok - ${name}`);
        console.error(error);
        process.exitCode = 1;
    }
};

// Configuración deliberadamente retorcida: un día cerrado entre semana, un rango
// normal, y tres días que cruzan la medianoche (18:00 -> 09:00).
const HOURS = {
    timezone: "America/Guayaquil",
    monday: { enabled: false, start: "09:00", end: "18:00" },
    tuesday: { enabled: true, start: "14:00", end: "20:00" },
    wednesday: { enabled: false, start: "09:00", end: "18:00" },
    thursday: { enabled: true, start: "18:00", end: "09:00" },
    friday: { enabled: true, start: "18:00", end: "09:00" },
    saturday: { enabled: true, start: "18:00", end: "09:00" },
    // Habilitado pero sin horas: n8n hace toMinutes(null) => null => cerrado.
    sunday: { enabled: true, start: "", end: "" },
};

const CASES = [
    { label: "martes 13:59, un minuto antes de abrir", at: "2026-08-11T18:59:00Z", day: "tuesday", time: "13:59", sqlResult: false },
    { label: "martes 14:00, el minuto exacto de apertura", at: "2026-08-11T19:00:00Z", day: "tuesday", time: "14:00", sqlResult: true },
    { label: "martes 19:59, último minuto abierto", at: "2026-08-12T00:59:00Z", day: "tuesday", time: "19:59", sqlResult: true },
    { label: "martes 20:00, el cierre no incluye su propio minuto", at: "2026-08-12T01:00:00Z", day: "tuesday", time: "20:00", sqlResult: false },
    { label: "miércoles 15:00, día deshabilitado aunque tenga horas", at: "2026-08-12T20:00:00Z", day: "wednesday", time: "15:00", sqlResult: false },
    { label: "jueves 23:00, dentro del rango que cruza medianoche", at: "2026-08-14T04:00:00Z", day: "thursday", time: "23:00", sqlResult: true },
    { label: "viernes 03:00, madrugada dentro del rango del propio viernes", at: "2026-08-14T08:00:00Z", day: "friday", time: "03:00", sqlResult: true },
    { label: "viernes 12:00, hueco entre el fin y el inicio", at: "2026-08-14T17:00:00Z", day: "friday", time: "12:00", sqlResult: false },
    { label: "domingo 12:00, habilitado pero sin horas configuradas", at: "2026-08-16T17:00:00Z", day: "sunday", time: "12:00", sqlResult: false },
];

for (const testCase of CASES) {
    test(`JS y SQL coinciden: ${testCase.label}`, () => {
        const status = computeServiceHoursLiveStatus(HOURS, new Date(testCase.at));
        assert.equal(status.day, testCase.day, "el día de la semana resuelto no coincide");
        assert.equal(status.timeLabel, testCase.time, "la hora local resuelta no coincide");
        assert.equal(
            status.withinWindow,
            testCase.sqlResult,
            `computeServiceHoursLiveStatus dice ${status.withinWindow} y public.service_hours_open_at dice ${testCase.sqlResult}`,
        );
    });
}

test("sin fila en bre.service_hours no hay restricción (igual que n8n: allow = true)", () => {
    // service_hours_open_at devuelve true cuando el negocio nunca configuró
    // horario, replicando `if (!serviceHours.configured) return allow: true`.
    // En el frontend ese caso no llega a computeServiceHoursLiveStatus: lo corta
    // antes BotServiceHours.configured. Se fija aquí para que quede escrito que
    // "sin configurar" NO significa "cerrado".
    const alwaysOpen = {
        timezone: "America/Guayaquil",
        monday: { enabled: true, start: "00:00", end: "23:59" },
        tuesday: { enabled: true, start: "00:00", end: "23:59" },
        wednesday: { enabled: true, start: "00:00", end: "23:59" },
        thursday: { enabled: true, start: "00:00", end: "23:59" },
        friday: { enabled: true, start: "00:00", end: "23:59" },
        saturday: { enabled: true, start: "00:00", end: "23:59" },
        sunday: { enabled: true, start: "00:00", end: "23:59" },
    };
    assert.equal(computeServiceHoursLiveStatus(alwaysOpen, new Date("2026-08-12T20:00:00Z")).withinWindow, true);
});
