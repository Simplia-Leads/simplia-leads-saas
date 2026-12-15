// Conjuntos de datos de la cuenta publicitaria (lista + asociacion) y normalizacion del celular
// que se manda a Meta. Fetch falso: nunca llama a Meta.
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url, { cache: false });
const { normalizePhone } = jiti("../../supabase/functions/_shared/meta-capi-payload.ts");
const { listAdAccountDatasets, mergeDatasetAssignments } = jiti("../../supabase/functions/_shared/meta-capi-transport.ts");

const test = async (name, fn) => {
    try {
        await fn();
        console.log(`ok - ${name}`);
    } catch (error) {
        console.error(`not ok - ${name}`);
        console.error(error);
        process.exitCode = 1;
    }
};

// ── Celular: el «+» y los ceros de marcacion se quitan en el servidor ──────────────────────────
await test("el celular pierde el «+», los espacios y los guiones", () => {
    assert.equal(normalizePhone("+593 98 026 7511"), "593980267511");
    assert.equal(normalizePhone("+49 151 2345678"), "491512345678");
    assert.equal(normalizePhone("+1 (415) 555-0101"), "14155550101");
    assert.equal(normalizePhone("(593) 98-026-7511"), "593980267511");
});

await test("el prefijo internacional «00» no forma parte del numero", () => {
    assert.equal(normalizePhone("00593980267511"), "593980267511");
    assert.equal(normalizePhone("0049 151 2345678"), "491512345678");
    assert.equal(normalizePhone("00 57 300 123 4567"), "573001234567");
});

await test("el celular local de Ecuador sigue recibiendo el 593", () => {
    assert.equal(normalizePhone("0980267511"), "593980267511");
    assert.equal(normalizePhone("980267511"), "593980267511");
    assert.equal(normalizePhone("593980267511"), "593980267511");
});

await test("un celular vacio o sin digitos queda vacio", () => {
    assert.equal(normalizePhone(""), "");
    assert.equal(normalizePhone(null), "");
    assert.equal(normalizePhone("sin telefono"), "");
});

// ── Lista de conjuntos de la cuenta publicitaria ────────────────────────────────────────────────
const originalFetch = globalThis.fetch;
const withFetch = async (handler, fn) => {
    globalThis.fetch = handler;
    try { await fn(); } finally { globalThis.fetch = originalFetch; }
};

await test("listAdAccountDatasets lee adspixels de la cuenta y quita el prefijo act_", async () => {
    const calls = [];
    await withFetch(async (url) => {
        calls.push(new URL(String(url)));
        return new Response(JSON.stringify({ data: [
            { id: "100000000000001", name: "Negocio Ejemplo capi events" },
            { id: "100000000000002", name: "Negocio Ejemplo Event Data" },
            { name: "sin id" },
        ] }), { status: 200 });
    }, async () => {
        const listed = await listAdAccountDatasets({ graphVersion: "v25.0", accessToken: "Bearer token-ficticio", adAccountId: "act_555" });
        assert.equal(listed.checked, true);
        assert.deepEqual(listed.datasets.map((d) => d.id), ["100000000000001", "100000000000002"]);
        assert.equal(calls[0].pathname, "/v25.0/act_555/adspixels");
        assert.equal(calls[0].searchParams.get("access_token"), "token-ficticio");
        assert.equal(calls[0].searchParams.get("fields"), "id,name");
    });
});

await test("listAdAccountDatasets no afirma nada si Meta falla, y no filtra el token", async () => {
    await withFetch(async () => new Response(JSON.stringify({ error: { message: "Permission denied" } }), { status: 403 }), async () => {
        const listed = await listAdAccountDatasets({ accessToken: "token-ficticio-secreto", adAccountId: "555" });
        assert.equal(listed.checked, false);
        assert.deepEqual(listed.datasets, []);
        assert.match(listed.error, /Permission denied/);
        assert.doesNotMatch(listed.error, /token-ficticio-secreto/);
    });
    await withFetch(async () => { throw new Error("network down"); }, async () => {
        const listed = await listAdAccountDatasets({ accessToken: "t", adAccountId: "555" });
        assert.equal(listed.checked, false);
        assert.match(listed.error, /network down/);
    });
});

await test("listAdAccountDatasets sin cuenta publicitaria no llama a Meta", async () => {
    let called = false;
    await withFetch(async () => { called = true; return new Response("{}"); }, async () => {
        const listed = await listAdAccountDatasets({ accessToken: "t", adAccountId: "" });
        assert.equal(listed.checked, false);
        assert.equal(called, false);
    });
});

// ── Mezcla de las dos lecturas ──────────────────────────────────────────────────────────────────
const targets = [
    { key: "principal", datasetId: "100000000000001" },
    { key: "whatsapp", datasetId: "100000000000002" },
];

await test("un conjunto en la lista cuenta como asociado aunque shared_accounts no lo vea", () => {
    const rows = mergeDatasetAssignments({
        targets,
        adAccountId: "555",
        checks: [
            { checked: true, assigned: true, adAccountId: "555", error: "" },
            { checked: true, assigned: false, adAccountId: "555", error: "" },
        ],
        listed: { checked: true, datasets: [{ id: "100000000000002", name: "Negocio Event Data" }], error: "" },
    });
    assert.equal(rows[0].assigned, true);
    assert.equal(rows[0].inList, false);
    assert.equal(rows[1].assigned, true);
    assert.equal(rows[1].inList, true);
    assert.equal(rows[1].datasetName, "Negocio Event Data");
});

await test("un conjunto fuera de la lista y sin asignar queda «sin asociar», verificado", () => {
    const [row] = mergeDatasetAssignments({
        targets: [targets[0]],
        adAccountId: "555",
        checks: [{ checked: true, assigned: false, adAccountId: "555", error: "" }],
        listed: { checked: true, datasets: [], error: "" },
    });
    assert.equal(row.checked, true);
    assert.equal(row.assigned, false);
    assert.equal(row.error, "");
});

await test("si Meta no pudo consultarse, no se afirma «sin asociar»: se reporta el motivo", () => {
    const [row] = mergeDatasetAssignments({
        targets: [targets[0]],
        adAccountId: "555",
        checks: [{ checked: false, assigned: false, adAccountId: "555", error: "Falta permiso business_management" }],
        listed: { checked: false, datasets: [], error: "No se pudo leer" },
    });
    assert.equal(row.checked, false);
    assert.equal(row.assigned, false);
    assert.match(row.error, /business_management/);
});
