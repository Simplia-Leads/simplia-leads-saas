import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// 2026-10-29: `confirm_zero_total_checkout` estaba despachada en payments-onboarding-api pero no figuraba en
// ninguna lista de acciones permitidas, así que «Confirmar sin pago» (código de descuento con total $0) devolvía
// «Acción desconocida». Typecheck, tests y build no lo ven: solo falla cuando alguien pulsa el botón.
const source = readFileSync(new URL('../../supabase/functions/payments-onboarding-api/index.ts', import.meta.url), 'utf8');
const setOf = (name) => new Set([...(source.match(new RegExp(`const ${name} = new Set\\(\\[([\\s\\S]*?)\\]\\)`))?.[1] ?? '').matchAll(/"([A-Za-z0-9_]+)"/g)].map((m) => m[1]));
const allowed = new Set(['PUBLIC_ACTIONS', 'ADMIN_ACTIONS', 'MEMBER_ACTIONS', 'CRON_ACTIONS'].flatMap((name) => [...setOf(name)]));
const dispatched = new Set([...source.matchAll(/action === "([A-Za-z0-9_]+)"/g)].map((m) => m[1]));

test('toda acción despachada está en alguna lista de acciones permitidas', () => {
    assert.ok(allowed.size > 30 && dispatched.size > 30, 'se leyeron las listas y los despachos');
    assert.deepEqual([...dispatched].filter((action) => !allowed.has(action)), []);
});

test('toda acción permitida tiene despacho', () => {
    assert.deepEqual([...allowed].filter((action) => !dispatched.has(action)), []);
});

test('«Confirmar sin pago» es pública (la usa quien aún no tiene sesión de pago) y el servidor revisa el $0', () => {
    assert.ok(setOf('PUBLIC_ACTIONS').has('confirm_zero_total_checkout'));
    const start = source.indexOf('const confirmZeroTotalCheckout');
    const body = source.slice(start, source.indexOf('const confirmPayphonePayment'));
    assert.match(body, /asNumber\(checkout\.total_amount_usd\) > 0 \|\| !code/, 'rechaza si hay monto o no hay código');
    assert.match(body, /Debes aceptar los Términos y Condiciones/, 'exige los términos antes');
});

await import("./oneTimeChargePure.test.mjs");
await import("./oneTimeChargeSql.test.mjs");
await import("./oneTimeChargeUi.test.mjs");
