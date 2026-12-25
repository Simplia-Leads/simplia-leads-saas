/**
 * Paridad del recordatorio al asesor (2026-12-24): `src/domain/assignment/attendReminder.ts` (la pantalla de Ajustes)
 * y `supabase/functions/_shared/attend-reminder.ts` (el barrido `lead-attend-reminder-sweep`) son COPIA EXACTA, porque
 * Deno no importa de `src/`. Si divergen, Ajustes diría un origen o un plazo y el correo saldría con otro, sin error.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const frontendPath = new URL("../../src/domain/assignment/attendReminder.ts", import.meta.url);
const backendPath = new URL("../../supabase/functions/_shared/attend-reminder.ts", import.meta.url);
const frontend = jiti("../../src/domain/assignment/attendReminder.ts");
const backend = jiti("../../supabase/functions/_shared/attend-reminder.ts");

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

const normalized = (url) => readFileSync(url, "utf8").replace(/\r\n/g, "\n");

test("los dos archivos son idénticos (sin contar el fin de línea)", () => {
    assert.equal(normalized(frontendPath), normalized(backendPath));
});

test("exportan lo mismo", () => {
    assert.deepEqual(Object.keys(frontend).sort(), Object.keys(backend).sort());
});

test("orígenes, nombres, explicaciones y valores por defecto coinciden", () => {
    for (const name of [
        "ATTEND_REMINDER_ORIGINS",
        "ATTEND_REMINDER_ORIGIN_LABELS",
        "ATTEND_REMINDER_ORIGIN_DESCRIPTIONS",
        "DEFAULT_ATTEND_REMINDER_ORIGINS",
        "DEFAULT_ATTEND_REMINDER_SETTINGS",
        "REMINDER_SCHEDULE_SOURCE_PHRASES",
        "ATTEND_REMINDER_MIN_HOURS",
        "ATTEND_REMINDER_MAX_HOURS",
        "DEFAULT_ATTEND_REMINDER_HOURS",
    ]) {
        assert.deepEqual(frontend[name], backend[name], name);
    }
});

test("las reglas responden igual en los dos lados", () => {
    const agenda = [{ day: "monday", enabled: true, startTime: "09:00", endTime: "17:00" }];
    const from = new Date("2026-12-18T22:00:00Z");
    const to = new Date("2026-12-21T16:30:00Z");
    for (const side of [frontend, backend]) {
        const { schedule, source } = side.resolveReminderSchedule(null, agenda);
        assert.equal(source, "agenda");
        assert.equal(side.inShiftMinutesBetween(schedule, "America/Guayaquil", from, to), 150);
    }
    assert.equal(frontend.effectiveAssignmentOrigin(null, "auto"), backend.effectiveAssignmentOrigin(null, "auto"));
    assert.equal(frontend.assignmentOriginForLeadAction("send_to_my_tray"), backend.assignmentOriginForLeadAction("send_to_my_tray"));
});

test("la lista de orígenes es la misma que acepta la base", () => {
    const sql = readFileSync(new URL("../../supabase/migrations/20261225100000_recordatorio_asesor_leads_por_atender.sql", import.meta.url), "utf8");
    const codes = frontend.ATTEND_REMINDER_ORIGINS.map((code) => `'${code}'`).join(", ");
    // El CHECK de lead_assignments.origin, el de los ajustes, el de los recordatorios y el espejo SQL del origen.
    assert.ok(sql.split(codes).length - 1 >= 4, `la migración debe listar exactamente (${codes})`);
    const defaults = frontend.DEFAULT_ATTEND_REMINDER_ORIGINS.map((code) => `'${code}'`).join(", ");
    assert.match(sql, new RegExp(`default array\\[${defaults}\\]::text\\[\\]`), "el valor por defecto de la columna");
    assert.match(sql, /attend_reminder_hours integer not null default 2/);
    assert.match(sql, /check \(attend_reminder_hours between 1 and 72\)/);
});
