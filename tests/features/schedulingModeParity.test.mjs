/**
 * Paridad del modo de agendamiento (2026-10-26) entre
 * src/domain/scheduling/schedulingMode.ts y
 * supabase/functions/_shared/scheduling-integration.ts. n8n calcula lo mismo
 * en SQL (`scheduling_mode` en Resolve Business): si se cambia la regla aquí,
 * hay que cambiarla también allá.
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const frontend = jiti("../../src/domain/scheduling/schedulingMode.ts");
const backend = jiti("../../supabase/functions/_shared/scheduling-integration.ts");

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

const status = (overrides = {}) => ({
    googleCalendarConfigured: false,
    microsoftConfigured: false,
    emailProvider: "google",
    calendarProvider: "google",
    ...overrides,
});

const cases = [
    ["trial", status({ googleCalendarConfigured: true }), "meetings", "demo"],
    ["trial", status(), "appointments", "demo"],
    ["paid", status(), "appointments", "no_email"],
    ["paid", status({ googleCalendarConfigured: true }), "appointments", "real"],
    ["paid", status({ googleCalendarConfigured: true, calendarProvider: "microsoft" }), "meetings", "no_email"],
    ["paid", status({ googleCalendarConfigured: true, calendarProvider: "microsoft" }), "appointments", "real"],
    ["paid", status({ microsoftConfigured: true, emailProvider: "microsoft", calendarProvider: "microsoft" }), "meetings", "real"],
    [null, status({ googleCalendarConfigured: true }), "meetings", "real"],
];

test("frontend and Deno resolve the same scheduling mode", () => {
    for (const [tier, value, objective, expected] of cases) {
        assert.equal(frontend.resolveSchedulingMode(tier, value, objective), expected, JSON.stringify([tier, value, objective]));
        assert.equal(backend.resolveSchedulingMode(tier, value, objective), expected, JSON.stringify([tier, value, objective]));
    }
});
