import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const {
    addBusinessHours,
    applyStatusTransition,
    businessMinutesBetween,
    SUPPORT_AUTO_CLOSE_MINUTES,
    SUPPORT_REMINDER_MINUTES,
    ticketDueDates,
} = jiti("../../supabase/functions/_shared/support-sla.ts");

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

// Lunes 2026-07-27 10:00 America/Guayaquil == 15:00 UTC.
const MONDAY_10AM_GYE = new Date("2026-07-27T15:00:00.000Z");

test("p0 resuelve en 4h hábiles, no en 'hoy a las 18:00' (bug corregido)", () => {
    const due = ticketDueDates(MONDAY_10AM_GYE, "p0");
    // 10:00 + 4h = 14:00 GYE == 19:00 UTC.
    assert.equal(due.resolutionDueAt, "2026-07-27T19:00:00.000Z");
});

test("matriz completa de primera respuesta y resolución (1 día hábil = 9h)", () => {
    const due = (priority) => ticketDueDates(MONDAY_10AM_GYE, priority);
    assert.equal(due("p0").firstResponseDueAt, addBusinessHours(MONDAY_10AM_GYE, 1).toISOString());
    assert.equal(due("p1").firstResponseDueAt, addBusinessHours(MONDAY_10AM_GYE, 4).toISOString());
    assert.equal(due("p2").firstResponseDueAt, addBusinessHours(MONDAY_10AM_GYE, 9).toISOString());
    assert.equal(due("p3").firstResponseDueAt, addBusinessHours(MONDAY_10AM_GYE, 18).toISOString());
    assert.equal(due("p1").resolutionDueAt, addBusinessHours(MONDAY_10AM_GYE, 9).toISOString());
    assert.equal(due("p2").resolutionDueAt, addBusinessHours(MONDAY_10AM_GYE, 27).toISOString());
    assert.equal(due("p3").resolutionDueAt, addBusinessHours(MONDAY_10AM_GYE, 45).toISOString());
});

test("businessMinutesBetween cuenta solo horas hábiles y salta el fin de semana", () => {
    // Mismo día, dentro de la ventana: 10:00 -> 12:00 = 120 min.
    const noon = new Date(MONDAY_10AM_GYE.getTime() + 2 * 3600000);
    assert.equal(businessMinutesBetween(MONDAY_10AM_GYE, noon), 120);

    // Viernes 17:00 -> Lunes siguiente 10:00: solo cuenta 1h del viernes (17-18)
    // + 1h del lunes (09-10) = 120 min; el fin de semana no suma nada.
    const friday5pm = new Date("2026-07-31T22:00:00.000Z"); // viernes 17:00 GYE
    const nextMonday10am = new Date("2026-08-03T15:00:00.000Z"); // lunes 10:00 GYE
    assert.equal(businessMinutesBetween(friday5pm, nextMonday10am), 120);

    assert.equal(businessMinutesBetween(noon, MONDAY_10AM_GYE), 0);
});

test("applyStatusTransition pausa el reloj al entrar a waiting_customer y lo retoma al salir", () => {
    const created = "2026-07-27T15:00:00.000Z"; // lunes 10:00 GYE

    const entering = applyStatusTransition({
        currentStatus: "in_review",
        nextStatus: "waiting_customer",
        currentPausedAt: null,
        currentPausedBusinessMinutes: 0,
        createdAt: created,
        priority: "p2",
        firstRespondedAt: created,
        now: MONDAY_10AM_GYE,
    });
    assert.equal(entering.pausedAt, MONDAY_10AM_GYE.toISOString());
    assert.equal(entering.resetReminder, true);
    assert.equal(entering.pausedBusinessMinutes, 0);

    // El cliente responde 3h hábiles después (13:00 GYE == 18:00 UTC).
    const respondedAt = new Date("2026-07-27T18:00:00.000Z");
    const leaving = applyStatusTransition({
        currentStatus: "waiting_customer",
        nextStatus: "in_review",
        currentPausedAt: entering.pausedAt,
        currentPausedBusinessMinutes: entering.pausedBusinessMinutes,
        createdAt: created,
        priority: "p2",
        firstRespondedAt: created,
        now: respondedAt,
    });
    assert.equal(leaving.pausedAt, null);
    assert.equal(leaving.pausedBusinessMinutes, 180);
    // p2 resolución = 27h + 3h pausadas = 30h desde created.
    assert.equal(leaving.resolutionDueAt, addBusinessHours(new Date(created), 30).toISOString());
});

test("applyStatusTransition no toca first_response_due_at si ya hubo primera respuesta", () => {
    const created = "2026-07-27T15:00:00.000Z";
    const result = applyStatusTransition({
        currentStatus: "in_review",
        nextStatus: "waiting_customer",
        currentPausedAt: null,
        currentPausedBusinessMinutes: 0,
        createdAt: created,
        priority: "p1",
        firstRespondedAt: created, // ya respondido
        now: MONDAY_10AM_GYE,
    });
    assert.equal(result.firstResponseDueAt, undefined);

    const withoutFirstResponse = applyStatusTransition({
        currentStatus: "in_review",
        nextStatus: "waiting_customer",
        currentPausedAt: null,
        currentPausedBusinessMinutes: 0,
        createdAt: created,
        priority: "p1",
        firstRespondedAt: null,
        now: MONDAY_10AM_GYE,
    });
    assert.notEqual(withoutFirstResponse.firstResponseDueAt, undefined);
});

test("umbrales del barrido son 2 y 5 días hábiles en minutos", () => {
    assert.equal(SUPPORT_REMINDER_MINUTES, 2 * 9 * 60);
    assert.equal(SUPPORT_AUTO_CLOSE_MINUTES, 5 * 9 * 60);
});
