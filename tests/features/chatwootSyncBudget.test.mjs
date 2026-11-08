// chatwoot-sync no debe dejarse cortar por el límite de 150 s: sin presupuesto no hay latido
// y el monitor avisa que el cron diario dejó de latir (incidente del 2026-11-04 al 07).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import createJiti from "jiti";

const { SYNC_ACCOUNT_START_BUDGET_MS, shouldStartNextAccount, rotateSyncTargets } =
    createJiti(import.meta.url)("../../supabase/functions/_shared/sync-run-budget.ts");

// Una cuenta lenta en curso tarda hasta ~50 s: empezar después del presupuesto rozaría los 150 s.
assert.ok(SYNC_ACCOUNT_START_BUDGET_MS + 60_000 <= 150_000, "el presupuesto deja margen para la cuenta en curso");

assert.equal(shouldStartNextAccount(0, 500_000, 0), true, "la primera cuenta siempre corre");
assert.equal(shouldStartNextAccount(0, 79_000, 3), true);
assert.equal(shouldStartNextAccount(0, 81_000, 3), false, "pasado el presupuesto no empieza otra");

const cuentas = ["a", "b", "c", "d", "e", "f"];
const DIA = 86_400_000;
const primeras = new Set();
for (let dia = 0; dia < 6; dia++) {
    const orden = rotateSyncTargets(cuentas, dia * DIA + 5 * 3_600_000);
    assert.deepEqual([...orden].sort(), cuentas, "no pierde ni duplica cuentas");
    primeras.add(orden[0]);
}
assert.equal(primeras.size, 6, "en 6 días cada cuenta empieza primera una vez");
assert.deepEqual(rotateSyncTargets(["solo"], 123), ["solo"]);

const fuente = readFileSync(new URL("../../supabase/functions/chatwoot-sync/index.ts", import.meta.url), "utf8");
assert.match(fuente, /for \(const target of rotateSyncTargets\(targets, runStartedAt\)\)/, "chatwoot-sync recorre en orden rotado");
assert.match(fuente, /shouldStartNextAccount\(runStartedAt, Date\.now\(\), results\.length\)/, "chatwoot-sync respeta el presupuesto");
console.log("ok - chatwoot-sync termina antes del límite y rota las cuentas");
