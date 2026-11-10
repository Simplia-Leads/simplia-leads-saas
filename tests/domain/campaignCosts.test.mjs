/**
 * Costos de WhatsApp en Campañas: formato, rangos de fecha y lectura del
 * archivo de tarifas de Meta. El precio de cada mensaje vive en SQL; aquí solo
 * lo que hace el navegador. Doc: docs/campaigns/COSTOS_Y_TARIFAS_WHATSAPP.md
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const costs = jiti("../../src/domain/campaigns/campaignCosts.ts");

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

const digits = (text) => text.replace(/[^\d,.-]/g, "");

// ---------------------------------------------------------------------------
// Formato
// ---------------------------------------------------------------------------

test("un total menor a 1 USD conserva hasta 4 decimales (0,0113 no se ve como 0,01)", () => {
    assert.equal(digits(costs.formatUsd(0.0113)), "0,0113");
    assert.equal(digits(costs.formatUsd(1.9639)), "1,96");
    assert.equal(digits(costs.formatUsd(0)), "0,00");
});

test("la tarifa por mensaje siempre muestra al menos 4 decimales", () => {
    assert.equal(digits(costs.formatUnitUsd(0.074)), "0,0740");
    assert.equal(digits(costs.formatUnitUsd(0.0008)), "0,0008");
});

test("un valor no numérico se formatea como cero", () => {
    assert.equal(digits(costs.formatUsd(Number.NaN)), "0,00");
});

// ---------------------------------------------------------------------------
// Rangos
// ---------------------------------------------------------------------------

test("«Este mes» va del día 1 a hoy al final del día", () => {
    const range = costs.resolveCostRangePreset("this_month", new Date(2026, 10, 9, 15, 30));
    assert.deepEqual([range.from.getFullYear(), range.from.getMonth(), range.from.getDate(), range.from.getHours()], [2026, 10, 1, 0]);
    assert.deepEqual([range.to.getDate(), range.to.getHours(), range.to.getMinutes()], [9, 23, 59]);
});

test("«Mes anterior» cubre el mes completo, también al cruzar de año", () => {
    const range = costs.resolveCostRangePreset("last_month", new Date(2027, 0, 15));
    assert.deepEqual([range.from.getFullYear(), range.from.getMonth(), range.from.getDate()], [2026, 11, 1]);
    assert.deepEqual([range.to.getFullYear(), range.to.getMonth(), range.to.getDate()], [2026, 11, 31]);
});

test("«Últimos 90 días» incluye hoy y los 89 anteriores", () => {
    const now = new Date(2026, 10, 9, 10);
    const range = costs.resolveCostRangePreset("last_90_days", now);
    const days = Math.round((range.to.getTime() - range.from.getTime()) / 86_400_000);
    assert.equal(days, 90);
});

test("un rango de un solo día va de 00:00 a 23:59:59.999", () => {
    const range = costs.normalizeDateRange(new Date(2026, 10, 3, 14), undefined);
    assert.equal(range.from.getHours(), 0);
    assert.equal(range.to.getDate(), 3);
    assert.equal(range.to.getMilliseconds(), 999);
});

test("monthsBetween incluye los meses vacíos del rango", () => {
    assert.deepEqual(costs.monthsBetween(new Date(2026, 9, 20), new Date(2027, 0, 2)), ["2026-10", "2026-11", "2026-12", "2027-01"]);
    assert.equal(costs.formatMonthLabel("2026-11"), "nov 26");
});

// ---------------------------------------------------------------------------
// Archivo de tarifas de Meta («List rates»)
// ---------------------------------------------------------------------------

const RATE_CARD = [
    ["Cost per message in USD on the WhatsApp Business Platform, effective October 1, 2026", "", "", ""],
    ["We charge on a per-message basis on the WhatsApp Business Platform. Learn more here:", "", "", "", "https://developers.facebook.com/docs/whatsapp/pricing"],
    [],
    ["Market", "Currency", "Marketing", "Utility", "Authentication", "Authentication-\nInternational", "Service", "Meta Business Agent"],
    ["Colombia", "USD", 0.0125, 0.0008, 0.0008, "n/a", 0.0008, "$2.00 USD / 1 M (million) tokens"],
    ["Rest of Latin America", "USD", 0.074, 0.0113, 0.0113, "n/a", 0.0113, "$2.00 USD / 1 M (million) tokens"],
    ["India", "USD", "0.0118", "0.0014", "0.0014", "0.0304", "0.0014", ""],
    ["Brazil", "BRL", 0.35, 0.04, 0.04, "n/a", 0.04, ""],
    ["Atlantis", "USD", 0.05, 0.01, 0.01, "n/a", 0.01, ""],
];

test("lee la hoja de Meta: encabezado, USD y las 4 categorías (ignora auth internacional y Business Agent)", () => {
    const parsed = costs.parseMetaRateCard(RATE_CARD);
    assert.match(parsed.effectiveLabel, /effective October 1, 2026/);
    const colombia = parsed.rows.find((row) => row.market === "Colombia");
    assert.deepEqual(colombia.prices, { marketing: 0.0125, utility: 0.0008, authentication: 0.0008, service: 0.0008 });
    const india = parsed.rows.find((row) => row.market === "India");
    assert.equal(india.prices.authentication, 0.0014, "no toma la columna Authentication-International");
});

test("una fila en otra moneda se omite con aviso", () => {
    const parsed = costs.parseMetaRateCard(RATE_CARD);
    assert.equal(parsed.rows.some((row) => row.market === "Brazil"), false);
    assert.ok(parsed.warnings.some((warning) => warning.includes("BRL")));
});

test("sin fila «Market» no inventa tarifas", () => {
    const parsed = costs.parseMetaRateCard([["hola", "mundo"], ["1", "2"]]);
    assert.equal(parsed.rows.length, 0);
    assert.equal(parsed.warnings.length, 1);
});

test("el diff devuelve solo lo que cambia y los mercados que no existen", () => {
    const parsed = costs.parseMetaRateCard(RATE_CARD);
    const diff = costs.diffRateCard(parsed.rows, {
        Colombia: { marketing: 0.0125, utility: 0.0008, authentication: 0.0008, service: 0.0008 },
        "Rest of Latin America": { marketing: 0.07, utility: 0.0113, authentication: 0.0113, service: 0.0113 },
        India: { marketing: 0.0118, utility: 0.0014, authentication: 0.0014 },
    });
    assert.deepEqual(diff.changes, [
        { market: "Rest of Latin America", category: "marketing", current: 0.07, next: 0.074 },
        { market: "India", category: "service", current: null, next: 0.0014 },
    ]);
    assert.deepEqual(diff.unknownMarkets, ["Atlantis"]);
});

test("las etiquetas de mercado usan el nombre exacto del archivo de Meta", () => {
    assert.equal(costs.metaMarketLabel("Rest of Latin America"), "Resto de Latinoamérica");
    assert.equal(costs.metaMarketLabel("Mexico"), "Tarifa propia");
    assert.equal(costs.isRegionalMarket("Other"), true);
});
