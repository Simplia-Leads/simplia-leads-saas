/**
 * Guarda estática sobre la semilla de tarifas de WhatsApp
 * (supabase/migrations/20261109210000_whatsapp_message_pricing.sql):
 *
 * - todo país sembrado apunta a un mercado que tiene tarifa (si no, quedaría
 *   sin precio y caería al comodín ZZ en silencio);
 * - no hay prefijos repetidos entre países (el prefijo más largo decide, y un
 *   empate haría que el país dependa del orden alfabético);
 * - los mercados regionales que la UI traduce existen con ese nombre exacto,
 *   que es el que trae la columna «Market» del archivo de Meta al importarlo.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const costs = jiti("../../src/domain/campaigns/campaignCosts.ts");
const sql = readFileSync(new URL("../../supabase/migrations/20261109210000_whatsapp_message_pricing.sql", import.meta.url), "utf8");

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

const countryRows = [...sql.matchAll(/\('([A-Z]{2})', '([^']+)', array\[([^\]]*)\](?:::text\[\])?, '([^']+)'\)/g)]
    .map(([, code, name, prefixes, market]) => ({
        code,
        name,
        market,
        prefixes: [...prefixes.matchAll(/'(\d+)'/g)].map((match) => match[1]),
    }));
const rateBlock = sql.slice(sql.indexOf("with market_rates"), sql.indexOf("insert into public.whatsapp_message_prices"));
const rateMarkets = new Set([...rateBlock.matchAll(/\('([^']+)', [\d.]+, [\d.]+, [\d.]+, [\d.]+\)/g)].map((match) => match[1]));

test("la semilla trae países y los 47 mercados de Meta", () => {
    assert.ok(countryRows.length > 200, `solo se leyeron ${countryRows.length} países`);
    assert.equal(rateMarkets.size, 47);
});

test("todo país apunta a un mercado con tarifa", () => {
    const orphans = countryRows.filter((row) => !rateMarkets.has(row.market)).map((row) => `${row.code} → ${row.market}`);
    assert.deepEqual(orphans, []);
});

test("todo mercado con tarifa tiene al menos un país", () => {
    const used = new Set(countryRows.map((row) => row.market));
    assert.deepEqual([...rateMarkets].filter((market) => !used.has(market)), []);
});

test("ningún prefijo se repite entre países", () => {
    const owner = new Map();
    const duplicated = [];
    for (const row of countryRows) {
        for (const prefix of row.prefixes) {
            if (owner.has(prefix)) duplicated.push(`${prefix}: ${owner.get(prefix)} y ${row.code}`);
            owner.set(prefix, row.code);
        }
    }
    assert.deepEqual(duplicated, []);
});

test("códigos de país únicos y el comodín ZZ sin prefijos", () => {
    const codes = countryRows.map((row) => row.code);
    assert.equal(new Set(codes).size, codes.length);
    const fallback = countryRows.find((row) => row.code === "ZZ");
    assert.ok(fallback, "falta ZZ");
    assert.deepEqual(fallback.prefixes, []);
    assert.equal(fallback.market, "Other");
});

test("los +1 de Puerto Rico, Rep. Dominicana y Jamaica van a Resto de Latinoamérica (no a Norteamérica)", () => {
    for (const code of ["PR", "DO", "JM"]) {
        const row = countryRows.find((item) => item.code === code);
        assert.equal(row.market, "Rest of Latin America", code);
        assert.ok(row.prefixes.every((prefix) => prefix.startsWith("1") && prefix.length === 4), code);
    }
    assert.equal(countryRows.find((row) => row.code === "EC").market, "Rest of Latin America");
});

test("cada mercado regional que traduce la UI existe con ese nombre exacto en la semilla", () => {
    for (const market of Object.keys(costs.META_MARKET_LABELS)) {
        assert.ok(rateMarkets.has(market), market);
    }
});
