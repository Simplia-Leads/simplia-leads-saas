// Calendario de la mensualidad (2026-12-28): las fechas que ven la pantalla y los correos de cobro.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (file) => readFileSync(path.join(root, file), "utf8");
const jiti = createJiti(import.meta.url);
const {
    DEFAULT_MONTHLY_PAYMENT_POLICY,
    PERIOD_CLOSE_RUN_UTC,
    formatNoticeDays,
    formatScheduleDate,
    monthlyPaymentPolicyFrom,
    monthlyPaymentSchedule,
    monthlyPaymentStatus,
    monthlyPaymentSteps,
} = jiti("../../src/domain/billing/monthlyPaymentSchedule.ts");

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

// El valor vivo de billing_settings.recurring_dunning en producción y en pruebas (leído el 2026-12-28).
const LIVE_POLICY = {
    due_day: 0,
    timezone: "America/Guayaquil",
    policy_version: 2,
    send_local_time: "08:00",
    suspend_after_days: 8,
    escalate_after_days: 15,
    past_due_after_days: 1,
    collection_days_after: [1, 3, 5],
    preventive_days_before: [7, 3, 1],
    cancellation_review_after_days: 30,
};
// El mes de Metrovalores: terminó el 27 de diciembre a las 14:06 de Ecuador y se cerró el 28 a las 00:10.
const METROVALORES_PERIOD_END = "2026-12-27T19:06:26.470685+00:00";

test("la política viva se lee igual que el respaldo", () => {
    assert.deepEqual(monthlyPaymentPolicyFrom(LIVE_POLICY), DEFAULT_MONTHLY_PAYMENT_POLICY);
});

test("lo que falta o no vale cae al respaldo, y los avisos se ordenan sin repetir", () => {
    assert.deepEqual(monthlyPaymentPolicyFrom(null), DEFAULT_MONTHLY_PAYMENT_POLICY);
    assert.deepEqual(monthlyPaymentPolicyFrom({ suspend_after_days: "x", past_due_after_days: 0, timezone: " " }), DEFAULT_MONTHLY_PAYMENT_POLICY);
    assert.deepEqual(monthlyPaymentPolicyFrom({ preventive_days_before: [1, 7, 3, 7] }).preventiveDaysBefore, [7, 3, 1]);
    assert.equal(monthlyPaymentPolicyFrom({ suspend_after_days: 10 }).suspendAfterDays, 10);
});

test("el mes de Metrovalores: aviso desde el 20, se paga desde el 28, hasta el 3 de enero, suspensión el 4", () => {
    assert.deepEqual(monthlyPaymentSchedule(METROVALORES_PERIOD_END, monthlyPaymentPolicyFrom(LIVE_POLICY)), {
        cycleEndDate: "2026-12-27",
        firstNoticeDate: "2026-12-20",
        payableFromDate: "2026-12-28",
        lastDayToPayDate: "2027-01-03",
        suspensionDate: "2027-01-04",
    });
});

test("un mes que termina antes del cierre de la madrugada se paga desde ese mismo día", () => {
    // 23:00 del 26 en Ecuador = 04:00 UTC del 27: el cierre de las 05:10 UTC (00:10 del 27) ya lo encuentra terminado.
    const schedule = monthlyPaymentSchedule("2026-12-27T04:00:00Z");
    assert.equal(schedule.cycleEndDate, "2026-12-26");
    assert.equal(schedule.payableFromDate, "2026-12-27");
    assert.equal(schedule.suspensionDate, "2027-01-03");
});

test("los días para pagar cuentan hasta el último día, y el día de la suspensión ya no hay plazo", () => {
    const policy = monthlyPaymentPolicyFrom(LIVE_POLICY);
    const at = (now) => monthlyPaymentStatus(METROVALORES_PERIOD_END, now, policy);
    assert.equal(at("2026-12-27T20:00:00Z").stage, "upcoming", "terminó el mes pero el cierre aún no corre");
    assert.deepEqual([at("2026-12-28T13:00:00Z").stage, at("2026-12-28T13:00:00Z").daysLeftToPay], ["payable", 6]);
    assert.deepEqual([at("2027-01-03T15:00:00Z").stage, at("2027-01-03T15:00:00Z").daysLeftToPay], ["last_day", 0]);
    // 23:30 del 3 de enero en Ecuador todavía es el último día, aunque en UTC ya sea el 4.
    assert.equal(at("2027-01-04T04:30:00Z").stage, "last_day");
    assert.equal(at("2027-01-04T06:00:00Z").stage, "suspended");
});

test("fechas y avisos en palabras", () => {
    assert.equal(formatScheduleDate("2027-01-03"), "3 de enero");
    assert.equal(formatScheduleDate("2027-01-03", true), "3 de enero de 2027");
    assert.equal(formatNoticeDays([7, 3, 1]), "7, 3 y 1 día antes");
    assert.equal(formatNoticeDays([5, 2]), "5 y 2 días antes");
    assert.equal(formatNoticeDays([7]), "7 días antes");
});

test("los pasos dicen las fechas reales del mes, con tarjeta o transferencia y qué pasa si no se paga", () => {
    const steps = monthlyPaymentSteps(monthlyPaymentSchedule(METROVALORES_PERIOD_END));
    assert.equal(steps.length, 5);
    assert.match(steps[0], /7, 3 y 1 día antes.*20 de diciembre/);
    assert.match(steps[1], /27 de diciembre termina tu mes\. El 28 de diciembre/);
    assert.match(steps[1], /con tarjeta o por transferencia/);
    assert.match(steps[2], /hasta el 3 de enero/);
    assert.match(steps[3], /4 de enero.*se suspende.*tu equipo \(asesores, marketing…\) no puede entrar/);
    assert.doesNotMatch(steps.join(" "), /D\+\d|D0/, "nunca la jerga interna de días");
});

test("la copia de Deno es idéntica", () => {
    assert.equal(
        read("supabase/functions/_shared/monthly-payment-schedule.ts"),
        read("src/domain/billing/monthlyPaymentSchedule.ts"),
    );
});

test("la hora del cierre y la regla de suspensión son las que agendan y usan las migraciones", () => {
    const migrations = readdirSync(path.join(root, "supabase/migrations")).filter((file) => file.endsWith(".sql")).sort();
    const closeSchedules = migrations
        .map((file) => read(`supabase/migrations/${file}`))
        .flatMap((sql) => [...sql.matchAll(/'billing-close-due-periods',\s*'([^']+)'/g)].map((match) => match[1]));
    assert.ok(closeSchedules.length > 0, "no se encontró el cron del cierre");
    assert.equal(closeSchedules[closeSchedules.length - 1], `${PERIOD_CLOSE_RUN_UTC.minute} ${PERIOD_CLOSE_RUN_UTC.hour} * * *`);

    const suspension = migrations
        .map((file) => read(`supabase/migrations/${file}`))
        .filter((sql) => sql.includes("create or replace function public.suspend_overdue_subscriptions()"))
        .pop();
    assert.match(suspension, /when overdue_days >= suspend_days then 'suspended'/, "se suspende AL cumplirse los días, no después");
});
