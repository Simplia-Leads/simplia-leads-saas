/**
 * Recordatorio al asesor por leads sin respuesta en «Leads por atender» (decisión del dueño, 2026-12-24).
 *
 * Cada caso es una frase de la decisión: el reloj cuenta solo horas de turno (turno del asesor → agenda del negocio →
 * horas corridas), encenderlo no es retroactivo, un plazo de 1 a 72 horas y los orígenes que eligió el negocio.
 * `src/domain/assignment/attendReminder.ts`; copia exacta en `supabase/functions/_shared/attend-reminder.ts`.
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const rule = jiti("../../src/domain/assignment/attendReminder.ts");
const { isOnWeeklyShift } = jiti("../../src/domain/assignment/weeklyShift.ts");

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

const TZ = "America/Guayaquil"; // UTC-5, sin horario de verano.
const at = (iso) => new Date(iso);

const window = (enabled, start = "", end = "") => ({ enabled, start, end });
const weekdays = (start, end) => ({
    monday: window(true, start, end),
    tuesday: window(true, start, end),
    wednesday: window(true, start, end),
    thursday: window(true, start, end),
    friday: window(true, start, end),
    saturday: window(false),
    sunday: window(false),
});

// La fila de organization_member_lead_settings tal como la devuelve Postgres (`time` con segundos).
const advisorRow = (overrides = {}) => ({
    has_schedule: true,
    available: true,
    monday_enabled: true, monday_start: "09:00:00", monday_end: "18:00:00",
    tuesday_enabled: true, tuesday_start: "09:00:00", tuesday_end: "18:00:00",
    wednesday_enabled: true, wednesday_start: "09:00:00", wednesday_end: "18:00:00",
    thursday_enabled: true, thursday_start: "09:00:00", thursday_end: "18:00:00",
    friday_enabled: true, friday_start: "09:00:00", friday_end: "18:00:00",
    saturday_enabled: false, saturday_start: null, saturday_end: null,
    sunday_enabled: false, sunday_start: null, sunday_end: null,
    ...overrides,
});

// ── Orígenes ──────────────────────────────────────────────────────────────────────────────────────────────

test("los cinco orígenes tienen código estable, nombre y explicación, y por defecto van todos menos «Tomado por el asesor»", () => {
    assert.deepEqual(rule.ATTEND_REMINDER_ORIGINS, ["assistant_handoff", "followup_queue", "admin", "transfer", "claim"]);
    assert.deepEqual(rule.ATTEND_REMINDER_ORIGIN_LABELS, {
        assistant_handoff: "Derivado por el asistente",
        followup_queue: "Cola de seguimiento humano",
        admin: "Enviado por un administrador",
        transfer: "Traspaso",
        claim: "Tomado por el asesor",
    });
    for (const origin of rule.ATTEND_REMINDER_ORIGINS) {
        assert.ok(rule.ATTEND_REMINDER_ORIGIN_DESCRIPTIONS[origin].length > 40, origin);
        assert.doesNotMatch(rule.ATTEND_REMINDER_ORIGIN_DESCRIPTIONS[origin], /chatwoot|\bbot\b/i, origin);
    }
    assert.deepEqual(rule.DEFAULT_ATTEND_REMINDER_ORIGINS, ["assistant_handoff", "followup_queue", "admin", "transfer"]);
});

test("una fila sin origen se lee por assigned_by, y el reparto automático cuenta como derivado por el asistente", () => {
    assert.equal(rule.effectiveAssignmentOrigin("followup_queue", "admin"), "followup_queue");
    assert.equal(rule.effectiveAssignmentOrigin(null, "admin"), "admin");
    assert.equal(rule.effectiveAssignmentOrigin(null, "transfer"), "transfer");
    assert.equal(rule.effectiveAssignmentOrigin(null, "claim"), "claim");
    assert.equal(rule.effectiveAssignmentOrigin(null, "auto"), "assistant_handoff");
    assert.equal(rule.effectiveAssignmentOrigin("inventado", "auto"), "assistant_handoff");
});

test("cada acción que pone un lead en una bandeja deja su origen", () => {
    for (const action of ["request_follow_up", "assign_follow_up", "send_to_my_tray"]) {
        assert.equal(rule.assignmentOriginForLeadAction(action), "followup_queue", action);
    }
    for (const action of ["send_to_advisor", "assign_from_listado", "request_lead", "return_to_attend"]) {
        assert.equal(rule.assignmentOriginForLeadAction(action), "admin", action);
    }
    for (const action of ["resolve", "register_sale", "mark_sale_lost", "send_to_listado", "otra"]) {
        assert.equal(rule.assignmentOriginForLeadAction(action), null, action);
    }
});

// ── Ajustes ───────────────────────────────────────────────────────────────────────────────────────────────

test("el plazo es un entero entre 1 y 72 horas", () => {
    assert.equal(rule.clampAttendReminderHours(2), 2);
    assert.equal(rule.clampAttendReminderHours("5"), 5);
    assert.equal(rule.clampAttendReminderHours(0), 1);
    assert.equal(rule.clampAttendReminderHours(500), 72);
    assert.equal(rule.clampAttendReminderHours(3.7), 3);
    assert.equal(rule.clampAttendReminderHours(null), 2);
    assert.equal(rule.clampAttendReminderHours("abc"), 2);
    assert.equal(rule.validateAttendReminderSettings({ enabled: true, hours: 0, origins: ["admin"] }), "Escribe un número entero de horas entre 1 y 72.");
    assert.equal(rule.validateAttendReminderSettings({ enabled: true, hours: 73, origins: ["admin"] }), "Escribe un número entero de horas entre 1 y 72.");
    assert.equal(rule.validateAttendReminderSettings({ enabled: true, hours: 1.5, origins: ["admin"] }), "Escribe un número entero de horas entre 1 y 72.");
    assert.equal(rule.validateAttendReminderSettings({ enabled: true, hours: 72, origins: ["admin"] }), null);
});

test("encendido sin ningún origen no se guarda; apagado sí", () => {
    assert.equal(rule.validateAttendReminderSettings({ enabled: true, hours: 2, origins: [] }), "Marca al menos un origen o apaga el recordatorio.");
    assert.equal(rule.validateAttendReminderSettings({ enabled: false, hours: 2, origins: [] }), null);
});

test("sin fila, el recordatorio está apagado con los valores por defecto; los orígenes se limpian y ordenan", () => {
    assert.deepEqual(rule.normalizeAttendReminderSettings(null), {
        enabled: false,
        hours: 2,
        origins: ["assistant_handoff", "followup_queue", "admin", "transfer"],
    });
    assert.deepEqual(rule.normalizeAttendReminderSettings({
        attend_reminder_enabled: true,
        attend_reminder_hours: 4,
        attend_reminder_origins: ["claim", "admin", "admin", "inventado"],
    }), { enabled: true, hours: 4, origins: ["admin", "claim"] });
    assert.deepEqual(rule.normalizeAttendReminderOrigins([]), []);
});

// ── El turno ─────────────────────────────────────────────────────────────────────────────────────────────

test("el turno del asesor manda; sin turno, la agenda del negocio; sin agenda, horas corridas", () => {
    const agenda = [
        { day: "monday", enabled: true, startTime: "08:00", endTime: "12:00" },
        { day: "tuesday", enabled: false, startTime: "08:00", endTime: "12:00" },
    ];
    const advisor = rule.resolveReminderSchedule(advisorRow(), agenda);
    assert.equal(advisor.source, "advisor");
    assert.deepEqual(advisor.schedule.monday, { enabled: true, start: "09:00", end: "18:00" });

    const noShift = rule.resolveReminderSchedule(advisorRow({ has_schedule: false }), agenda);
    assert.equal(noShift.source, "agenda");
    assert.deepEqual(noShift.schedule.monday, { enabled: true, start: "08:00", end: "12:00" });
    assert.equal(noShift.schedule.tuesday.enabled, false);

    assert.equal(rule.resolveReminderSchedule(null, agenda).source, "agenda");
    assert.deepEqual(rule.resolveReminderSchedule(null, []), { schedule: null, source: "none" });
    assert.deepEqual(rule.resolveReminderSchedule(null, null), { schedule: null, source: "none" });
});

test("un turno cargado sin ningún día usable no cuenta como turno: el reloj nunca avanzaría", () => {
    const allOff = advisorRow(Object.fromEntries(
        ["monday", "tuesday", "wednesday", "thursday", "friday"].map((day) => [`${day}_enabled`, false]),
    ));
    assert.equal(rule.scheduleFromAdvisorSettings(allOff), null);
    assert.equal(rule.resolveReminderSchedule(allOff, null).source, "none");
    // La agenda no cruza la medianoche: inicio ≥ fin es un día cerrado (como agenda-slots.ts).
    assert.equal(rule.scheduleFromAgendaWeeklyHours([{ day: "monday", enabled: true, startTime: "18:00", endTime: "09:00" }]), null);
});

test("sin horario cuentan las horas corridas", () => {
    assert.equal(rule.inShiftMinutesBetween(null, TZ, at("2026-12-21T10:00:00Z"), at("2026-12-21T12:30:00Z")), 150);
});

test("fuera de turno el reloj no avanza: un lead del viernes a las 17:00 lleva 1 h de turno el lunes a las 9:00", () => {
    // Viernes 2026-12-18 17:00 en Guayaquil = 22:00Z; lunes 2026-12-21 09:00 = 14:00Z.
    const schedule = weekdays("09:00", "18:00");
    assert.equal(rule.inShiftMinutesBetween(schedule, TZ, at("2026-12-18T22:00:00Z"), at("2026-12-21T14:00:00Z")), 60);
    // Lunes 11:30: 1 h del viernes + 2 h 30 del lunes.
    assert.equal(rule.inShiftMinutesBetween(schedule, TZ, at("2026-12-18T22:00:00Z"), at("2026-12-21T16:30:00Z")), 210);
});

test("un turno que cruza la medianoche cuenta como en weeklyShift.ts (ventana del día en curso)", () => {
    const night = {
        monday: window(true, "22:00", "06:00"),
        tuesday: window(true, "22:00", "06:00"),
        wednesday: window(false),
        thursday: window(false),
        friday: window(false),
        saturday: window(false),
        sunday: window(false),
    };
    // Lunes 21:00 → martes 07:00 local (lunes 2026-12-21).
    const minutes = rule.inShiftMinutesBetween(night, TZ, at("2026-12-22T02:00:00Z"), at("2026-12-22T12:00:00Z"));
    assert.equal(minutes, 2 * 60 + 6 * 60);
});

const SCHEDULES = [
    weekdays("09:00", "18:00"),
    { ...weekdays("08:30", "12:15"), saturday: window(true, "10:00", "14:00") },
    { ...weekdays("22:00", "06:00"), sunday: window(true, "00:00", "23:59") },
    weekdays("09:00", "09:00"),
];
const ZONES = ["America/Guayaquil", "America/Bogota", "America/New_York", "Europe/Madrid"];

test("en cada instante, «¿está en turno?» responde lo mismo que isOnWeeklyShift de weeklyShift.ts", () => {
    // Pseudoaleatorio con semilla: la prueba es reproducible. 2027 trae los dos cambios de horario de verano.
    let seed = 20261224;
    const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const from = at("2026-12-01T00:00:00Z").getTime();
    const span = at("2027-12-01T00:00:00Z").getTime() - from;
    for (const schedule of SCHEDULES) {
        for (const zone of ZONES) {
            for (let i = 0; i < 40; i += 1) {
                const instant = new Date(from + Math.floor(next() * span));
                assert.equal(
                    rule.isInReminderShift(schedule, zone, instant),
                    isOnWeeklyShift(schedule, zone, instant),
                    `${zone} ${instant.toISOString()}`,
                );
            }
        }
    }
    assert.equal(rule.isInReminderShift(null, TZ, new Date()), isOnWeeklyShift(null, TZ, new Date()));
});

test("sumar de límite en límite da lo mismo que mirar minuto a minuto", () => {
    const cases = [
        { tz: "America/Guayaquil", from: "2026-12-18T20:07:13Z", hours: 80 },
        { tz: "America/Bogota", from: "2026-12-19T03:41:00Z", hours: 60 },
        // Con horario de verano: el cambio de marzo y el de octubre caen dentro de la ventana.
        { tz: "America/New_York", from: "2027-03-12T18:23:45Z", hours: 72 },
        { tz: "Europe/Madrid", from: "2027-10-29T21:00:30Z", hours: 72 },
    ];
    for (const schedule of SCHEDULES) {
        for (const { tz, from, hours } of cases) {
            const start = at(from);
            const end = new Date(start.getTime() + hours * 3_600_000);
            // Minuto a minuto, contando también los pedazos de minuto del principio y del final.
            let brute = 0;
            const firstMinute = Math.ceil(start.getTime() / 60_000) * 60_000;
            if (rule.isInReminderShift(schedule, tz, start)) brute += (firstMinute - start.getTime()) / 60_000;
            let t = firstMinute;
            for (; t + 60_000 <= end.getTime(); t += 60_000) {
                if (rule.isInReminderShift(schedule, tz, new Date(t))) brute += 1;
            }
            if (t < end.getTime() && rule.isInReminderShift(schedule, tz, new Date(t))) brute += (end.getTime() - t) / 60_000;
            const computed = rule.inShiftMinutesBetween(schedule, tz, start, end);
            assert.ok(Math.abs(computed - brute) < 0.001, `${tz} ${from}: calculado ${computed}, minuto a minuto ${brute}`);
        }
    }
});

test("más de dos semanas: las semanas completas se multiplican y da lo mismo que mirar minuto a minuto", () => {
    // Sin horario de verano el resultado es exacto: cada semana repite el mismo horario.
    const sparse = { ...weekdays("09:00", "18:00"), tuesday: window(false), wednesday: window(true, "22:00", "02:00") };
    for (const schedule of [sparse, ...SCHEDULES]) {
        const start = at("2026-11-03T14:23:41Z");
        const end = new Date(start.getTime() + 23 * 24 * 3_600_000 + 7 * 60_000);
        let brute = 0;
        const firstMinute = Math.ceil(start.getTime() / 60_000) * 60_000;
        if (rule.isInReminderShift(schedule, TZ, start)) brute += (firstMinute - start.getTime()) / 60_000;
        let t = firstMinute;
        for (; t + 60_000 <= end.getTime(); t += 60_000) {
            if (rule.isInReminderShift(schedule, TZ, new Date(t))) brute += 1;
        }
        if (t < end.getTime() && rule.isInReminderShift(schedule, TZ, new Date(t))) brute += (end.getTime() - t) / 60_000;
        const computed = rule.inShiftMinutesBetween(schedule, TZ, start, end);
        assert.ok(Math.abs(computed - brute) < 0.001, `calculado ${computed}, minuto a minuto ${brute}`);
    }
});

test("un turno de una hora a la semana igual llega a un plazo de 24 horas: nada se descarta por antiguo", () => {
    // Revisión de Codex en el PR #146: con la ventana de 60 días este caso nunca vencía (como mucho 9 horas).
    const oneHourMondays = {
        monday: window(true, "09:00", "10:00"),
        tuesday: window(false), wednesday: window(false), thursday: window(false),
        friday: window(false), saturday: window(false), sunday: window(false),
    };
    const assignedAt = at("2026-01-05T12:00:00Z"); // lunes 07:00 en Guayaquil
    const now = new Date(assignedAt.getTime() + 30 * 7 * 24 * 3_600_000 + 6 * 3_600_000); // 30 semanas después, lunes 13:00
    // 31 lunes con su hora de turno: el de la asignación, los 29 de en medio y el de hoy.
    const minutes = rule.inShiftMinutesBetween(oneHourMondays, TZ, assignedAt, now);
    assert.equal(minutes, 31 * 60);
    const evaluation = rule.evaluateAttendReminder({ assignedAt, now, thresholdHours: 24, schedule: oneHourMondays, timezone: TZ });
    assert.equal(evaluation.due, true);
});

test("lo que aún no vence se vuelve a mirar en el momento más temprano en que podría vencer, nunca después", () => {
    const now = at("2026-12-21T15:00:00Z");
    const notYet = { due: false, clockStartedAt: now, inShiftMinutes: 50, thresholdHours: 2 };
    assert.equal(rule.nextAttendReminderCheckAt(notYet, now).toISOString(), "2026-12-21T16:10:00.000Z");
    // Le faltan 5 minutos de turno: el cron corre cada 15, así que antes no vale la pena mirar.
    assert.equal(rule.nextAttendReminderCheckAt({ ...notYet, inShiftMinutes: 115 }, now).toISOString(), "2026-12-21T15:15:00.000Z");
    // Con cualquier horario, el turno no corre más rápido que el reloj: la hora calculada nunca pasa la real.
    // Viernes 16:30 con turno de 9 a 18 y plazo de 4 horas: 1 h 30 el viernes y 2 h 30 el lunes, vence el lunes 11:30.
    const schedule = weekdays("09:00", "18:00");
    const assignedAt = at("2026-12-18T21:30:00Z");
    const dueAt = at("2026-12-21T16:30:00Z").getTime();
    let cursor = new Date(assignedAt.getTime() + 60_000);
    for (let i = 0; i < 200; i += 1) {
        const evaluation = rule.evaluateAttendReminder({ assignedAt, now: cursor, thresholdHours: 4, schedule, timezone: TZ });
        if (evaluation.due) break;
        const next = rule.nextAttendReminderCheckAt(evaluation, cursor);
        assert.ok(next.getTime() <= dueAt, `${next.toISOString()} pasa el vencimiento`);
        cursor = next;
    }
    assert.equal(cursor.getTime(), dueAt);
    assert.equal(rule.evaluateAttendReminder({ assignedAt, now: cursor, thresholdHours: 4, schedule, timezone: TZ }).due, true);
});

test("un huso inválido no rompe el lote: cae en el de Ecuador", () => {
    const schedule = weekdays("09:00", "18:00");
    const valid = rule.inShiftMinutesBetween(schedule, TZ, at("2026-12-21T14:00:00Z"), at("2026-12-21T16:00:00Z"));
    assert.equal(rule.inShiftMinutesBetween(schedule, "No/Existe", at("2026-12-21T14:00:00Z"), at("2026-12-21T16:00:00Z")), valid);
});

// ── ¿Ya toca? ────────────────────────────────────────────────────────────────────────────────────────────

test("toca cuando las horas de turno llegan al plazo, no antes", () => {
    const schedule = weekdays("09:00", "18:00");
    const base = { assignedAt: "2026-12-21T14:00:00Z", thresholdHours: 2, schedule, timezone: TZ };
    const before = rule.evaluateAttendReminder({ ...base, now: at("2026-12-21T15:59:00Z") });
    assert.equal(before.due, false);
    assert.equal(before.inShiftMinutes, 119);
    const due = rule.evaluateAttendReminder({ ...base, now: at("2026-12-21T16:00:00Z") });
    assert.equal(due.due, true);
    assert.equal(due.thresholdHours, 2);
});

test("asignado el viernes a las 17:30 con plazo de 2 horas: llega el lunes a las 10:30, no el viernes a las 19:30", () => {
    const schedule = weekdays("09:00", "18:00");
    const base = { assignedAt: "2026-12-18T22:30:00Z", thresholdHours: 2, schedule, timezone: TZ };
    assert.equal(rule.evaluateAttendReminder({ ...base, now: at("2026-12-19T00:30:00Z") }).due, false);
    assert.equal(rule.evaluateAttendReminder({ ...base, now: at("2026-12-21T15:29:00Z") }).due, false);
    assert.equal(rule.evaluateAttendReminder({ ...base, now: at("2026-12-21T15:30:00Z") }).due, true);
});

test("encenderlo no es retroactivo: el reloj arranca en el más tardío entre la asignación y el encendido", () => {
    const evaluation = rule.evaluateAttendReminder({
        assignedAt: "2026-12-01T14:00:00Z",
        enabledAt: "2026-12-21T14:00:00Z",
        now: at("2026-12-21T15:00:00Z"),
        thresholdHours: 2,
        schedule: null,
        timezone: TZ,
    });
    assert.equal(evaluation.due, false);
    assert.equal(evaluation.clockStartedAt.toISOString(), "2026-12-21T14:00:00.000Z");
    assert.equal(evaluation.inShiftMinutes, 60);
    // Asignado después del encendido: cuenta desde la asignación.
    const later = rule.evaluateAttendReminder({
        assignedAt: "2026-12-21T14:30:00Z",
        enabledAt: "2026-12-21T14:00:00Z",
        now: at("2026-12-21T16:30:00Z"),
        thresholdHours: 2,
        schedule: null,
        timezone: TZ,
    });
    assert.equal(later.clockStartedAt.toISOString(), "2026-12-21T14:30:00.000Z");
    assert.equal(later.due, true);
});

test("una asignación sin fecha nunca toca", () => {
    assert.equal(rule.evaluateAttendReminder({ assignedAt: null, now: new Date(), thresholdHours: 1, schedule: null, timezone: TZ }).due, false);
});

test("el tiempo esperado se escribe en horas y minutos", () => {
    assert.equal(rule.formatWaitedTime(45), "45 min");
    assert.equal(rule.formatWaitedTime(120), "2 h");
    assert.equal(rule.formatWaitedTime(190.7), "3 h 10 min");
    assert.equal(rule.formatWaitedTime(-3), "0 min");
});
