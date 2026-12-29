// readAllPages: la lectura completa de una consulta de PostgREST (src/infrastructure/supabase/readAllPages.ts).
// La tabla falsa responde como el servidor: corta en 1000 filas por petición aunque se pidan más, y no avisa.
import assert from "node:assert/strict";
import test from "node:test";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { readAllPages, POSTGREST_MAX_ROWS } = jiti("../../src/infrastructure/supabase/readAllPages.ts");

const fakeTable = (total, { failOnCall = -1 } = {}) => {
    const rows = Array.from({ length: total }, (_, index) => ({ id: index + 1 }));
    const calls = [];
    const fetchPage = async (from, to) => {
        calls.push([from, to]);
        if (calls.length - 1 === failOnCall) return { data: null, error: new Error("permission denied for table x") };
        return { data: rows.slice(from, Math.min(to + 1, from + POSTGREST_MAX_ROWS)), error: null };
    };
    return { rows, calls, fetchPage };
};

test("una sola petición se corta en la fila 1000 sin avisar: el fallo que readAllPages evita", async () => {
    const table = fakeTable(2345);
    const { data } = await table.fetchPage(0, 4999);
    assert.equal(data.length, POSTGREST_MAX_ROWS);
});

test("lee todas las filas aunque pasen del tope, en orden y sin repetir", async () => {
    const table = fakeTable(2345);
    const rows = await readAllPages(table.fetchPage);
    assert.deepEqual(rows.map((row) => row.id), table.rows.map((row) => row.id));
    assert.deepEqual(table.calls, [[0, 999], [1000, 1999], [2000, 2999]]);
});

test("un múltiplo exacto de la página pide una página vacía más y termina", async () => {
    const table = fakeTable(2000);
    assert.equal((await readAllPages(table.fetchPage)).length, 2000);
    assert.deepEqual(table.calls, [[0, 999], [1000, 1999], [2000, 2999]]);
});

test("una tabla vacía, o una respuesta sin datos, hace una sola petición", async () => {
    const table = fakeTable(0);
    assert.deepEqual(await readAllPages(table.fetchPage), []);
    assert.equal(table.calls.length, 1);
    assert.deepEqual(await readAllPages(async () => ({ data: null, error: null })), []);
});

test("una página más chica pagina con ese tamaño", async () => {
    const table = fakeTable(5);
    assert.deepEqual((await readAllPages(table.fetchPage, 2)).map((row) => row.id), [1, 2, 3, 4, 5]);
    assert.deepEqual(table.calls, [[0, 1], [2, 3], [4, 5]]);
});

test("una página mayor que el tope se rechaza: volvería recortada, parecería la última y faltaría el resto", async () => {
    // Era el caso de fetchPricingTable: `.range(0, 4999)` devolvía 1000 filas y nadie lo notaba.
    for (const pageSize of [POSTGREST_MAX_ROWS + 1, 5000, 0, -1, 1.5, Number.NaN]) {
        await assert.rejects(readAllPages(fakeTable(10).fetchPage, pageSize), RangeError, `pageSize ${pageSize}`);
    }
});

test("un error de PostgREST se lanza tal cual, sin devolver filas a medias", async () => {
    const table = fakeTable(2500, { failOnCall: 1 });
    await assert.rejects(readAllPages(table.fetchPage), /permission denied for table x/);
    assert.equal(table.calls.length, 2);
});

test("un fetchPage que ignora el rango no pide la misma página para siempre", async () => {
    let calls = 0;
    const samePageForever = async () => {
        calls += 1;
        return { data: [{ id: 1 }], error: null };
    };
    await assert.rejects(readAllPages(samePageForever, 1), /ignora el rango/);
    assert.equal(calls, 1000);
});
