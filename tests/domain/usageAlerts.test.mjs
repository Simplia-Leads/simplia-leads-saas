import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { resourceUsageStatus, usageAlertLevel } = jiti("../../src/domain/billing/usageAlerts.ts");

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

test("usageAlertLevel resuelve los tres umbrales y el estado normal", () => {
    assert.equal(usageAlertLevel(50, 150), "ok");
    assert.equal(usageAlertLevel(105, 150), "warning"); // 70%
    assert.equal(usageAlertLevel(135, 150), "critical"); // 90%
    assert.equal(usageAlertLevel(150, 150), "over"); // 100%
    assert.equal(usageAlertLevel(200, 150), "over"); // >100%
});

test("un plan sin cupo definido (included=0) nunca alerta", () => {
    assert.equal(usageAlertLevel(500, 0), "ok");
});

test("resourceUsageStatus calcula disponible, excedente y porcentaje", () => {
    const status = resourceUsageStatus(135, 150);
    assert.equal(status.included, 150);
    assert.equal(status.used, 135);
    assert.equal(status.available, 15);
    assert.equal(status.extra, 0);
    assert.equal(status.percentage, 90);
    assert.equal(status.level, "critical");
});

test("resourceUsageStatus reporta el excedente una vez superado el cupo", () => {
    const status = resourceUsageStatus(180, 150);
    assert.equal(status.available, 0);
    assert.equal(status.extra, 30);
    assert.equal(status.percentage, 120);
    assert.equal(status.level, "over");
});

test("resourceUsageStatus nunca produce negativos con valores inválidos", () => {
    const status = resourceUsageStatus(-5, 150);
    assert.equal(status.used, 0);
    assert.equal(status.available, 150);
    assert.equal(status.extra, 0);
});
