// Conjuntos de datos de la cuenta publicitaria (lista + asociacion) y normalizacion del celular
// que se manda a Meta. Fetch falso: nunca llama a Meta.
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url, { cache: false });
const { normalizePhone } = jiti("../../supabase/functions/_shared/meta-capi-payload.ts");
const {
    listAdAccountDatasets, mergeDatasetAssignments, resolveDatasetOwner, assignDatasetToAdAccount, verifyDatasetAssignment, explainAssignmentFailure, readTokenGrants,
} = jiti("../../supabase/functions/_shared/meta-capi-transport.ts");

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
        assert.equal(calls[0].searchParams.get("fields"), "id,name,owner_business{id,name}");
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

// ── Portafolio dueño del conjunto: nombre, portafolio y a que cuenta se asocia ────────────────────
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
/** Un Meta falso que contesta por ruta y apunta cada llamada, para ver en que orden se pregunta. */
const fakeMeta = (routes) => {
    const calls = [];
    const handler = async (url, init) => {
        const u = new URL(String(url));
        calls.push({ path: u.pathname.replace(/^\/v[\d.]+\//, ""), method: init?.method || "GET", params: u.searchParams });
        for (const [match, reply] of routes) {
            if (typeof match === "string" ? u.pathname.endsWith(match) : match(u)) return typeof reply === "function" ? reply(u, init) : reply;
        }
        return json({ error: { message: "ruta no prevista" } }, 404);
    };
    return { handler, calls };
};

await test("el portafolio sale del propio conjunto cuando Meta lo devuelve", async () => {
    const meta = fakeMeta([["/100000000000001", json({ id: "100000000000001", name: "Negocio capi events", owner_business: { id: "900001", name: "Portafolio Demo" } })]]);
    await withFetch(meta.handler, async () => {
        const owner = await resolveDatasetOwner({ accessToken: "t", datasetId: "100000000000001", adAccountId: "act_555" });
        assert.equal(owner.source, "dataset");
        assert.equal(owner.businessId, "900001");
        assert.equal(owner.businessName, "Portafolio Demo");
        assert.equal(owner.datasetName, "Negocio capi events");
        assert.equal(meta.calls.length, 1, "no pregunta mas si el conjunto ya lo dijo");
    });
});

await test("sin owner_business, el portafolio es el de la cuenta publicitaria guardada", async () => {
    const meta = fakeMeta([
        ["/100000000000001", json({ id: "100000000000001", name: "Negocio capi events" })],
        ["/act_555", json({ id: "act_555", business: { id: "900002", name: "Portafolio de la cuenta" } })],
    ]);
    await withFetch(meta.handler, async () => {
        const owner = await resolveDatasetOwner({ accessToken: "t", datasetId: "100000000000001", adAccountId: "555" });
        assert.equal(owner.source, "ad_account");
        assert.equal(owner.businessId, "900002");
        assert.equal(owner.datasetName, "Negocio capi events", "el nombre se conserva aunque el portafolio venga de otro lado");
        assert.ok(meta.calls.some((c) => c.path === "act_555" && c.params.get("fields") === "business{id,name}"));
    });
});

await test("sin cuenta publicitaria ni owner_business, un unico portafolio del token sirve; con varios no se adivina", async () => {
    const one = fakeMeta([
        ["/100000000000001", json({ id: "100000000000001", name: "X" })],
        ["/me/businesses", json({ data: [{ id: "900003", name: "Unico" }] })],
    ]);
    await withFetch(one.handler, async () => {
        const owner = await resolveDatasetOwner({ accessToken: "t", datasetId: "100000000000001" });
        assert.equal(owner.source, "me_businesses");
        assert.equal(owner.businessId, "900003");
    });
    const many = fakeMeta([
        ["/100000000000001", json({ id: "100000000000001", name: "X" })],
        ["/me/businesses", json({ data: [{ id: "1", name: "A" }, { id: "2", name: "B" }] })],
    ]);
    await withFetch(many.handler, async () => {
        const owner = await resolveDatasetOwner({ accessToken: "t", datasetId: "100000000000001" });
        assert.equal(owner.businessId, "");
        assert.equal(owner.source, "");
    });
});

await test("si Meta niega todo, el motivo de Meta queda en `reason` y el token no se filtra", async () => {
    const meta = fakeMeta([[() => true, json({ error: { message: "(#200) Permission denied" } }, 403)]]);
    await withFetch(meta.handler, async () => {
        const owner = await resolveDatasetOwner({ accessToken: "token-ficticio-secreto", datasetId: "100000000000001", adAccountId: "555" });
        assert.equal(owner.businessId, "");
        assert.match(owner.reason, /Permission denied/);
        assert.doesNotMatch(owner.reason, /token-ficticio-secreto/);
    });
});

await test("asociar usa la cuenta publicitaria recibida y el portafolio de esa cuenta cuando el conjunto no lo dice", async () => {
    const meta = fakeMeta([
        ["/100000000000001/shared_accounts", (u, init) => init?.method === "POST" ? json({ success: true }) : json({ data: [] })],
        ["/100000000000001", json({ id: "100000000000001", name: "Negocio capi events" })],
        ["/act_555", json({ id: "act_555", business: { id: "900002", name: "Portafolio de la cuenta" } })],
    ]);
    await withFetch(meta.handler, async () => {
        const result = await assignDatasetToAdAccount({ accessToken: "t", datasetId: "100000000000001", adAccountId: "act_555" });
        assert.deepEqual(result, { assigned: true, already: false, error: "" });
        const post = meta.calls.find((c) => c.method === "POST");
        assert.equal(post.params.get("account_id"), "555", "el prefijo act_ se quita: Meta lo pide sin el");
        assert.equal(post.params.get("business"), "900002");
    });
});

await test("asociar sin poder saber el portafolio dice por que y no inventa uno", async () => {
    const meta = fakeMeta([[() => true, json({ error: { message: "Unsupported get request" } }, 400)]]);
    await withFetch(meta.handler, async () => {
        const result = await assignDatasetToAdAccount({ accessToken: "t", datasetId: "100000000000001", adAccountId: "555" });
        assert.equal(result.assigned, false);
        assert.match(result.error, /portafolio/);
        assert.match(result.error, /Unsupported get request/);
        assert.equal(meta.calls.some((c) => c.method === "POST"), false, "no asocia a ciegas");
    });
});

await test("la comprobacion devuelve nombre y portafolio del conjunto y funciona sin owner_business", async () => {
    const meta = fakeMeta([
        ["/100000000000001/shared_accounts", json({ data: [{ id: "act_555" }] })],
        ["/100000000000001", json({ id: "100000000000001", name: "Negocio capi events" })],
        ["/act_555", json({ id: "act_555", business: { id: "900002", name: "Portafolio de la cuenta" } })],
    ]);
    await withFetch(meta.handler, async () => {
        const check = await verifyDatasetAssignment({ accessToken: "t", datasetId: "100000000000001", adAccountId: "555" });
        assert.equal(check.checked, true);
        assert.equal(check.assigned, true);
        assert.equal(check.datasetName, "Negocio capi events");
        assert.equal(check.businessName, "Portafolio de la cuenta");
    });
});

await test("la lista lleva el portafolio de cada conjunto y cae a id+nombre si Meta no deja pedirlo", async () => {
    const meta = fakeMeta([[(u) => u.pathname.endsWith("/adspixels"), (u) =>
        u.searchParams.get("fields").includes("owner_business")
            ? json({ error: { message: "campo no disponible" } }, 400)
            : json({ data: [{ id: "100000000000001", name: "A" }] })]]);
    await withFetch(meta.handler, async () => {
        const listed = await listAdAccountDatasets({ accessToken: "t", adAccountId: "555" });
        assert.equal(listed.checked, true);
        assert.deepEqual(listed.datasets, [{ id: "100000000000001", name: "A", businessId: "", businessName: "" }]);
    });
});

await test("la fila mezclada trae nombre y portafolio de la comprobacion o de la lista", () => {
    const rows = mergeDatasetAssignments({
        targets,
        adAccountId: "555",
        checks: [
            { checked: true, assigned: false, adAccountId: "555", error: "", datasetName: "Principal", businessId: "9", businessName: "Portafolio" },
            { checked: true, assigned: false, adAccountId: "555", error: "", datasetName: "", businessId: "", businessName: "" },
        ],
        listed: { checked: true, datasets: [{ id: "100000000000002", name: "Negocio Event Data", businessId: "8", businessName: "Otro" }], error: "" },
    });
    assert.equal(rows[0].datasetName, "Principal");
    assert.equal(rows[0].businessName, "Portafolio");
    assert.equal(rows[1].datasetName, "Negocio Event Data");
    assert.equal(rows[1].businessName, "Otro");
});

// ── El rechazo de «asociar» dice lo que Meta dijo y lo que el token REALMENTE tiene ───────────────
const metaDenied = JSON.stringify({ error: { message: "(#200) Permission error", code: 200, fbtrace_id: "ABC123" } });
const base = { metaText: metaDenied, status: 403, datasetId: "100000000000001", datasetName: "Negocio capi events", adAccountId: "act_555", businessId: "900002", businessName: "Portafolio Demo", businessSource: "ad_account" };
const grants = (scopes, targets = {}) => ({ known: true, scopes, targets });

await test("un token CON los permisos ya no se culpa: se muestra lo que dijo Meta y que activos revisar", () => {
    const text = explainAssignmentFailure({ ...base, grants: grants(["ads_management", "business_management", "ads_read"]) });
    assert.match(text, /Meta respondió: \(#200\) Permission error/);
    assert.match(text, /el problema no es el token/);
    assert.doesNotMatch(text, /le falta/);
    assert.match(text, /«Portafolio Demo» \(900002\), que es el de tu cuenta publicitaria/);
    assert.match(text, /Asignar activos/);
    assert.match(text, /referencia ABC123/);
});

await test("si de verdad falta un permiso, dice cual y solo ese", () => {
    const text = explainAssignmentFailure({ ...base, grants: grants(["ads_read", "business_management"]) });
    assert.match(text, /le falta: ads_management\./);
    assert.doesNotMatch(text, /le falta: .*business_management/);
});

await test("un permiso atado a otros activos se avisa por separado", () => {
    const text = explainAssignmentFailure({
        ...base,
        grants: grants(["ads_management", "business_management"], { ads_management: ["777"], business_management: ["900002"] }),
    });
    assert.match(text, /ads_management está limitado a otros activos y no incluye tu cuenta publicitaria \(act_555\)/);
    assert.doesNotMatch(text, /business_management está limitado/);
});

await test("sin poder leer los permisos del token no se afirma nada sobre ellos", () => {
    const text = explainAssignmentFailure({ ...base, grants: { known: false, scopes: [], targets: {} } });
    assert.doesNotMatch(text, /le falta|sí tiene|no es el token/);
    assert.match(text, /Meta respondió/);
});

await test("el titulo y el mensaje para el usuario de Meta ganan al texto tecnico", () => {
    const text = explainAssignmentFailure({
        ...base,
        metaText: JSON.stringify({ error: { message: "tecnico", error_user_title: "Sin acceso", error_user_msg: "No eres administrador del portafolio" } }),
        grants: grants(["ads_management", "business_management"]),
    });
    assert.match(text, /Meta respondió: Sin acceso: No eres administrador del portafolio/);
    assert.doesNotMatch(text, /tecnico/);
});

await test("asociar con un rechazo de Meta ya no adivina: lee los permisos reales y no filtra el token", async () => {
    const meta = fakeMeta([
        ["/100000000000001/shared_accounts", (u, init) => init?.method === "POST" ? json(JSON.parse(metaDenied), 403) : json({ data: [] })],
        ["/100000000000001", json({ id: "100000000000001", name: "Negocio capi events", owner_business: { id: "900002", name: "Portafolio Demo" } })],
        ["/debug_token", json({ data: { is_valid: true, scopes: ["ads_management", "business_management"], granular_scopes: [] } })],
    ]);
    await withFetch(meta.handler, async () => {
        const result = await assignDatasetToAdAccount({ accessToken: "token-ficticio-secreto", datasetId: "100000000000001", adAccountId: "555" });
        assert.equal(result.assigned, false);
        assert.match(result.error, /Permission error/);
        assert.match(result.error, /el problema no es el token/);
        assert.doesNotMatch(result.error, /token-ficticio-secreto/);
    });
});

await test("readTokenGrants devuelve los permisos y los activos de cada uno, y no afirma si Meta falla", async () => {
    const ok = fakeMeta([["/debug_token", json({ data: { scopes: ["ads_management"], granular_scopes: [{ scope: "ads_management", target_ids: ["555"] }] } })]]);
    await withFetch(ok.handler, async () => {
        assert.deepEqual(await readTokenGrants({ accessToken: "t" }), { known: true, scopes: ["ads_management"], targets: { ads_management: ["555"] } });
    });
    await withFetch(async () => json({ error: { message: "x" } }, 400), async () => {
        assert.equal((await readTokenGrants({ accessToken: "t" })).known, false);
    });
});
