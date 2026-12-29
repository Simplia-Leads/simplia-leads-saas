/**
 * Copia de negocios de producción a pruebas (scripts/pruebas/, docs/operacion/ENTORNO_DE_PRUEBAS.md §15).
 *
 * Qué protege:
 *   - Solo se copian los 4 negocios que se mudan, y nunca hacia producción.
 *   - Toda tabla de un negocio está decidida (copiar u omitir con motivo), contra la foto del catálogo de
 *     producción del 2026-12-09. La herramienta hace lo mismo contra el catálogo vivo de pruebas.
 *   - Nunca viajan secretos, colas de envío, audiencias ni tokens.
 *   - Con session_replication_role = replica no hay llaves foráneas: enforceIntegrity no deja nada colgando.
 *   - El SQL de escritura funciona de verdad: se corre en PGlite con los casos difíciles (disparadores que
 *     lanzan, identidad «always», columna generada, token con valor por defecto, secuencia compartida por
 *     LIKE … INCLUDING DEFAULTS, auth.users) y una falla no deja nada escrito.
 *   - El lector de producción solo hace GET.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";

import {
    existingKeys,
    existingOrganizations,
    existingUsers,
    readAuthColumns,
    readCatalog,
    readGlobalRows,
    writeClone,
} from "../../scripts/pruebas/clone-db.mjs";
import {
    applyTransform,
    assertStagingDestination,
    authIdentityRow,
    authUserRow,
    buildInsertSql,
    chunkRows,
    CLONE_ORGANIZATIONS,
    enforceIntegrity,
    insertColumns,
    integrityKey,
    maskEmail,
    parseSignatureLine,
    planProblems,
    readOrder,
    referencedIds,
    remapGlobalReferences,
    requiredUsers,
    STAGING_WEBHOOK_PATHS,
    resolveCloneTargets,
    scanForSecrets,
    STORAGE_REFS,
    storageTargets,
    TABLE_PLAN,
    unclassifiedTables,
    unknownColumns,
} from "../../scripts/pruebas/clone-plan.mjs";
import { createProductionReader, withoutSslParams } from "../../scripts/pruebas/clonar-negocios.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const PRODUCTION_SIGNATURES = JSON.parse(readFileSync(join(ROOT, "tests", "features", "cloneCatalog.2026-12-29.json"), "utf8"))
    .tables.map(parseSignatureLine);

// ── 1. A quién y hacia dónde ─────────────────────────────────────────────────────────────────────────────

test("solo los 4 negocios que se mudan; Test 3, Prodeseg y Metrovalores se quedan en producción", () => {
    assert.deepEqual(Object.values(CLONE_ORGANIZATIONS).sort(), ["Prodeseg Test", "Test 100", "Test 4", "testpayhone"]);
    const staysInProduction = [
        "d9df8297-bf6c-4e5e-8a83-b5e8a97b0fd7", // Test 3 Leads SaaS
        "9defe45f-76f5-47e2-b50a-e673d60993e3", // Prodeseg
        "6300f698-7fe9-4c1a-8717-90ae1d3cfced", // Metrovalores
    ];
    for (const id of staysInProduction) assert.ok(!(id in CLONE_ORGANIZATIONS));
    assert.deepEqual(resolveCloneTargets([]).sort(), Object.keys(CLONE_ORGANIZATIONS).sort());
    assert.deepEqual(resolveCloneTargets([" C4DB1264-CB2A-4ABE-AD25-DF2381BA3DD4 "]), ["c4db1264-cb2a-4abe-ad25-df2381ba3dd4"]);
    for (const id of staysInProduction) assert.throws(() => resolveCloneTargets([id]), /Solo se copian/);
});

test("el destino es pruebas, nunca producción", () => {
    assert.throws(() => assertStagingDestination({ name: "produccion", isProduction: true }), /solo escribe en pruebas/);
    assert.throws(() => assertStagingDestination(null), /solo escribe en pruebas/);
    assert.doesNotThrow(() => assertStagingDestination({ name: "pruebas", isProduction: false }));
});

// ── 2. Cada tabla de un negocio está decidida ───────────────────────────────────────────────────────────

test("la foto del catálogo de producción no tiene tablas de un negocio sin decidir", () => {
    assert.ok(PRODUCTION_SIGNATURES.length > 150, "la foto está completa");
    assert.deepEqual(unclassifiedTables(PRODUCTION_SIGNATURES), []);
});

test("cada tabla del plan existe en producción (no hay entradas viejas)", () => {
    const tables = new Set(PRODUCTION_SIGNATURES.map((signature) => signature.table));
    assert.deepEqual(Object.keys(TABLE_PLAN).filter((table) => !tables.has(table)), []);
});

test("una tabla nueva de un negocio, o colgada de una copiada, detiene la copia", () => {
    const withNew = [
        ...PRODUCTION_SIGNATURES,
        { table: "public.lead_new_register", keys: ["organization_id"], parents: ["public.organizations"] },
        { table: "public.qualification_new_child", keys: [], parents: ["public.qualification_requests"] },
        { table: "public.child_of_skipped", keys: [], parents: ["public.bot_event_deliveries"] },
    ];
    assert.deepEqual(unclassifiedTables(withNew), ["public.lead_new_register", "public.qualification_new_child"]);
});

test("nunca viajan secretos, colas de envío, audiencias ni tokens", () => {
    const mustSkip = [
        "public.organization_integration_secrets",
        "public.organization_pending_meta_configs",
        "public.organization_invitations",
        "public.organization_member_email_changes",
        "public.checkout_access_tokens",
        "public.bot_event_deliveries",
        "public.qualification_handoff_notifications",
        "public.lead_team_notices",
        "public.billing_notification_deliveries",
        "public.campaign_recipients",
        "public.campaign_imports",
        "public.n8n_error_logs",
        "cw.n8n_error_logs",
        "cw.meta_capi_events",
        "public.trial_identity_registry",
        "public.mkt_contacts",
    ];
    for (const table of mustSkip) {
        assert.equal(TABLE_PLAN[table]?.mode, "skip", `${table} no se copia`);
        assert.ok(TABLE_PLAN[table].reason.length > 10, `${table} dice por qué`);
    }
});

test("lo que se copia y podría actuar solo queda apagado, sin token o en pausa", () => {
    const now = "2026-12-09T12:00:00.000Z";
    const [account] = applyTransform("public.organization_chatwoot_accounts", [
        { organization_id: "o", chatwoot_account_id: 1, webhook_route_token: "token-de-produccion", webhook_routed_at: now },
    ], now);
    assert.ok(!("webhook_route_token" in account), "pruebas genera su propio token");
    assert.equal(account.webhook_routed_at, null, "y crea su webhook al conectar");

    const campaigns = applyTransform("public.campaigns", [
        { id: 1, status: "sending" }, { id: 2, status: "scheduled" }, { id: 3, status: "completed" }, { id: 4, status: "draft" },
    ], now);
    assert.deepEqual(campaigns.map((row) => row.status), ["paused", "paused", "completed", "draft"]);
    assert.equal(campaigns[0].paused_at, now);
    assert.equal(campaigns[2].paused_at, undefined);

    const [capi] = applyTransform("cw.meta_capi_configs", [{ access_token: "EAA", enabled: true, sweeper_enabled: true }], now);
    assert.deepEqual([capi.access_token, capi.enabled, capi.sweeper_enabled, capi.sweeper_lead_enabled], [null, false, false, false]);
    const [ads] = applyTransform("cw.meta_ads_configs", [{ access_token: "EAA", enabled: true }], now);
    assert.deepEqual([ads.access_token, ads.enabled], [null, false]);
    assert.equal(applyTransform("cw.automated_reports", [{ is_active: true }], now)[0].is_active, false);
    const [followups] = applyTransform("public.organization_campaign_settings", [{ enabled: true, enabled_at: now }], now);
    assert.deepEqual([followups.enabled, followups.enabled_at], [false, null]);

    const original = [{ id: 1, status: "sending" }];
    applyTransform("public.campaigns", original, now);
    assert.equal(original[0].status, "sending", "nunca muta lo leído");
});

// n8n es el mismo en los dos entornos (decisión del dueño, 2026-12-10). La fila google_calendar_oauth guarda el id
// de una credencial de n8n-padre: copiada, guardar Google en pruebas sobrescribiría la de producción. La fila n8n
// guarda la ruta del webhook: copiada tal cual, cleanup-expired-trials borraría el webhook de producción.
test("integration_project_ids: sin la credencial de Google de producción y con la ruta de n8n de pruebas", () => {
    const now = "2026-12-10T12:00:00.000Z";
    const [[productionPath, stagingPath]] = Object.entries(STAGING_WEBHOOK_PATHS);
    const rows = applyTransform("public.integration_project_ids", [
        { id: "g", integration: "google_calendar_oauth", external_project_id: "lz9jfGOfGasyFLM7", metadata: {} },
        { id: "m", integration: "microsoft_graph_oauth", external_project_id: "app-client-id", metadata: { tenantId: "t" } },
        {
            id: "n", integration: "n8n", external_project_id: productionPath,
            metadata: { objective: "meetings", webhookUrl: `https://n8n-padre.simpliaconsulting.com/webhook/${productionPath}` },
        },
    ], now);
    assert.deepEqual(rows.map((row) => row.id), ["m", "n"], "la credencial de Google de producción no viaja");
    assert.equal(rows[0].external_project_id, "app-client-id", "Microsoft guarda el id de su app, no algo de n8n");
    assert.equal(rows[1].external_project_id, stagingPath);
    assert.equal(rows[1].metadata.webhookUrl, `https://n8n-padre.simpliaconsulting.com/webhook/${stagingPath}`);
    assert.equal(rows[1].metadata.objective, "meetings");
    assert.throws(
        () => applyTransform("public.integration_project_ids", [{ integration: "n8n", external_project_id: "ruta-vieja", metadata: {} }], now),
        /no está en n8n\/environments\/pruebas\.json/,
        "una ruta desconocida detiene la copia: pruebas quedaría apuntando al flujo de producción",
    );
});
test("cada columna de Storage de una tabla copiada tiene su bucket", () => {
    const expected = [
        "bre.catalog_documents.storage_path",
        "bre.source_documents.storage_path",
        "public.campaign_email_assets.storage_path",
        "public.lead_payment_proofs.storage_path",
        "public.lead_request_files.storage_path",
        "public.lead_sales_documents.pdf_storage_path",
        "public.payment_proofs.storage_path",
        "public.support_ticket_attachments.storage_path",
        "public.tax_documents.pdf_storage_path",
        "public.tax_documents.xml_storage_path",
    ];
    assert.deepEqual(STORAGE_REFS.map((ref) => `${ref.table}.${ref.path}`).sort(), expected);
    for (const ref of STORAGE_REFS) assert.equal(TABLE_PLAN[ref.table].mode, "copy", `${ref.table} se copia`);

    const targets = storageTargets(new Map([
        ["public.payment_proofs", [
            { storage_path: "org/a.pdf", storage_bucket: "payment-proofs-v2" },
            { storage_path: "org/b.pdf", storage_bucket: null },
            { storage_path: "org/b.pdf", storage_bucket: "" },
        ]],
        ["public.tax_documents", [{ pdf_storage_path: "f.pdf", xml_storage_path: null }]],
    ]));
    assert.deepEqual(targets.map((target) => `${target.bucket}/${target.path}`), [
        "payment-proofs-v2/org/a.pdf",
        "payment-proofs/org/b.pdf",
        "tax-documents/f.pdf",
    ]);
});

test("orden de lectura: cada tabla después de la que la filtra; las de usuario al final", () => {
    const order = readOrder();
    const position = (table) => order.indexOf(table);
    for (const table of order) {
        const { scope } = TABLE_PLAN[table];
        if (scope.by === "project") assert.ok(position("bre.projects") < position(table), table);
        if (scope.by === "parent") assert.ok(position(scope.parent) < position(table), table);
    }
    assert.deepEqual(order.slice(-2).sort(), ["public.internal_role_assignments", "public.user_profiles"]);
    assert.equal(order.length, Object.values(TABLE_PLAN).filter((entry) => entry.mode === "copy").length);
});

test("checkout_intents trae también los checkouts que apuntan las filas copiadas, aunque no tengan negocio", () => {
    // 2026-12-12: dos checkouts de Test 4 y testpayhone se hicieron antes de crear el negocio (organization_id
    // vacío). Leídos solo por negocio, no viajaban, enforceIntegrity dejaba en null el checkout_intent_id de sus
    // pagos y el --apply chocaba con payment_intents_single_origin_check (el ensayo no lo veía).
    const { scope } = TABLE_PLAN["public.checkout_intents"];
    const declared = new Set((scope.referencedBy ?? []).map((ref) => ref.table));
    const copiedChildren = PRODUCTION_SIGNATURES
        .filter((signature) => signature.parents.includes("public.checkout_intents"))
        .map((signature) => signature.table)
        .filter((table) => TABLE_PLAN[table]?.mode === "copy");
    assert.ok(copiedChildren.includes("public.payment_intents"), "la foto conoce el caso");
    assert.deepEqual(copiedChildren.filter((table) => !declared.has(table)), [], "cada tabla copiada que apunta a un checkout está declarada");

    const order = readOrder();
    for (const table of declared) assert.ok(order.indexOf(table) < order.indexOf("public.checkout_intents"), `${table} se lee antes`);

    const rowsByTable = new Map([
        ["public.payment_intents", [{ id: "p1", checkout_intent_id: "sin-negocio" }, { id: "p2", checkout_intent_id: "del-negocio" }, { id: "p3", checkout_intent_id: null }]],
        ["public.organization_subscriptions", [{ id: "s1", source_checkout_intent_id: "sin-negocio" }]],
    ]);
    assert.deepEqual(referencedIds(scope, rowsByTable, [{ id: "del-negocio" }]), ["sin-negocio"], "solo lo que falta, sin repetir");
    assert.deepEqual(referencedIds({ by: "organization", column: "organization_id" }, rowsByTable, []), [], "un alcance sin referencias no lee nada más");
});

// ── 3. Integridad sin llaves foráneas ───────────────────────────────────────────────────────────────────

const catalogOf = (entries) => new Map(entries.map((entry) => [entry.table, entry]));
const column = (name, notNull = false) => ({ name, notNull, generated: false, identity: "", sequence: null });

test("lo opcional que apunta a algo que no se copia queda en null; lo obligatorio no se copia, en cascada", () => {
    const catalogByTable = catalogOf([
        { table: "public.parents", columns: [column("id", true)], foreignKeys: [] },
        {
            table: "public.children",
            columns: [column("id", true), column("parent_id", true), column("plan_id"), column("owner_id")],
            foreignKeys: [
                { columns: ["parent_id"], parent: "public.parents", parentColumns: ["id"] },
                { columns: ["plan_id"], parent: "public.global_plans", parentColumns: ["id"] },
                { columns: ["owner_id"], parent: "auth.users", parentColumns: ["id"] },
            ],
        },
        {
            table: "public.grandchildren",
            columns: [column("id", true), column("child_id", true)],
            foreignKeys: [{ columns: ["child_id"], parent: "public.children", parentColumns: ["id"] }],
        },
    ]);
    const rowsByTable = new Map([
        ["public.parents", [{ id: 1 }]],
        ["public.children", [
            { id: 10, parent_id: 1, plan_id: "p-ok", owner_id: "u1" },
            { id: 11, parent_id: 1, plan_id: "p-missing", owner_id: "u-gone" },
            { id: 12, parent_id: 2, plan_id: null, owner_id: null },
        ]],
        ["public.grandchildren", [{ id: 100, child_id: 10 }, { id: 101, child_id: 12 }]],
    ]);
    const report = enforceIntegrity({
        rowsByTable,
        catalogByTable,
        outsideKeys: (parent) => (parent === "public.global_plans" ? new Set([integrityKey(["p-ok"])]) : new Set()),
        userIds: ["u1"],
    });
    assert.deepEqual(rowsByTable.get("public.children").map((row) => row.id), [10, 11]);
    assert.deepEqual(rowsByTable.get("public.children")[1], { id: 11, parent_id: 1, plan_id: null, owner_id: null });
    assert.deepEqual(rowsByTable.get("public.grandchildren").map((row) => row.id), [100], "el nieto de la fila omitida tampoco");
    const summary = Object.fromEntries(report.map((item) => [`${item.table}.${item.columns.join("+")}`, [item.nulled, item.dropped]]));
    assert.deepEqual(summary, {
        "public.children.parent_id": [0, 1],
        "public.children.plan_id": [1, 0],
        "public.children.owner_id": [1, 0],
        "public.grandchildren.child_id": [0, 1],
    });
});

test("una llave compuesta con una columna opcional se resuelve poniéndola en null (MATCH SIMPLE)", () => {
    const catalogByTable = catalogOf([
        { table: "public.groups", columns: [column("organization_id", true), column("id", true)], foreignKeys: [] },
        {
            table: "public.invites",
            columns: [column("id", true), column("organization_id", true), column("group_id")],
            foreignKeys: [{ columns: ["organization_id", "group_id"], parent: "public.groups", parentColumns: ["organization_id", "id"] }],
        },
    ]);
    const rowsByTable = new Map([
        ["public.groups", [{ organization_id: "o1", id: "g1" }]],
        ["public.invites", [{ id: 1, organization_id: "o1", group_id: "g1" }, { id: 2, organization_id: "o1", group_id: "g9" }]],
    ]);
    enforceIntegrity({ rowsByTable, catalogByTable, outsideKeys: () => new Set(), userIds: [] });
    assert.deepEqual(rowsByTable.get("public.invites").map((row) => [row.id, row.organization_id, row.group_id]),
        [[1, "o1", "g1"], [2, "o1", null]]);
});

test("las llaves comparan igual un bigint de PostgREST (número) y de node-postgres (texto)", () => {
    assert.equal(integrityKey([123, "o1"]), integrityKey(["123", "o1"]));
});

test("usuarios: los que una columna obligatoria nombra se crean; los de una opcional, no", () => {
    const catalogByTable = catalogOf([{
        table: "bre.projects",
        columns: [column("id", true), column("created_by", true), column("updated_by")],
        foreignKeys: [
            { columns: ["created_by"], parent: "auth.users", parentColumns: ["id"] },
            { columns: ["updated_by"], parent: "auth.users", parentColumns: ["id"] },
        ],
    }]);
    const rowsByTable = new Map([["bre.projects", [{ id: "p", created_by: "creator", updated_by: "editor" }]]]);
    const { userIds, extra } = requiredUsers({ rowsByTable, catalogByTable, baseUserIds: ["member"] });
    assert.deepEqual(userIds, ["creator", "member"]);
    assert.equal(extra.get("creator"), "bre.projects.created_by");
});

test("los ids de planes y descuentos se traducen por su código; sin equivalente, la fila no se copia", () => {
    const catalogByTable = catalogOf([{
        table: "public.organization_subscriptions",
        columns: [column("id", true), column("plan_id", true)],
        foreignKeys: [{ columns: ["plan_id"], parent: "public.subscription_plans", parentColumns: ["id"] }],
    }]);
    const rowsByTable = new Map([["public.organization_subscriptions", [
        { id: 1, plan_id: "prod-growth" },
        { id: 2, plan_id: "prod-legacy" },
    ]]]);
    const report = remapGlobalReferences({
        rowsByTable,
        catalogByTable,
        productionGlobals: new Map([["public.subscription_plans", [{ id: "prod-growth", code: "growth" }, { id: "prod-legacy", code: "legacy" }]]]),
        stagingGlobals: new Map([["public.subscription_plans", [{ id: "staging-growth", code: "growth" }]]]),
    });
    assert.deepEqual(report, [{ table: "public.organization_subscriptions", column: "plan_id", parent: "public.subscription_plans", remapped: 1, missing: 1 }]);
    enforceIntegrity({
        rowsByTable,
        catalogByTable,
        outsideKeys: () => new Set([integrityKey(["staging-growth"])]),
        userIds: [],
    });
    assert.deepEqual(rowsByTable.get("public.organization_subscriptions"), [{ id: 1, plan_id: "staging-growth" }]);
});

test("una columna que producción tiene y pruebas no detiene la copia", () => {
    assert.deepEqual(unknownColumns([{ id: 1, nueva: 2 }], { columns: [column("id")] }), ["nueva"]);
});

// ── 4. Revisión antes de copiar ─────────────────────────────────────────────────────────────────────────

test("lo que tiene forma de credencial se informa sin mostrarse", () => {
    const openAiShaped = `sk-proj-${"a".repeat(30)}`;
    const found = scanForSecrets(new Map([
        ["public.organizations", [{ id: 1, metadata: { note: `clave ${openAiShaped}` } }, { id: 2, metadata: { note: "nada" } }]],
        ["cw.messages_v2", [{ content: "hola", count: 3 }]],
    ]));
    assert.deepEqual(found, [{ table: "public.organizations", column: "metadata", kind: "OpenAI", rows: 1 }]);
    assert.ok(!JSON.stringify(found).includes(openAiShaped));
    assert.equal(maskEmail("juan@ejemplo.com"), "j***@ejemplo.com");
    assert.equal(maskEmail(null), "***");
});

// ── 5. Producción solo se lee ───────────────────────────────────────────────────────────────────────────

test("el lector de producción solo hace GET: filas paginadas y por lotes, usuarios y archivos", async () => {
    const calls = [];
    const fakeFetch = async (url, init) => {
        calls.push({ url, method: init.method, headers: init.headers });
        const { pathname, searchParams } = new URL(url);
        if (pathname.startsWith("/rest/v1/")) {
            const offset = Number(searchParams.get("offset"));
            const rows = offset === 0 ? Array.from({ length: 1000 }, (_, index) => ({ id: index })) : [{ id: 1000 }];
            return new Response(JSON.stringify(rows), { status: 200 });
        }
        if (pathname.startsWith("/auth/v1/admin/users/")) return new Response("{}", { status: pathname.endsWith("/nadie") ? 404 : 200 });
        return new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "content-type": "application/pdf" } });
    };
    const reader = createProductionReader({ baseUrl: "https://produccion.invalid", key: "llave", fetchImpl: fakeFetch });

    const rows = await reader.rows("cw.messages_v2", {
        column: "organization_id",
        values: Array.from({ length: 150 }, (_, index) => `org-${index}`),
        order: ["organization_id", "id"],
    });
    assert.equal(rows.length, 2002, "dos lotes de valores, cada uno con dos páginas");
    assert.equal(await reader.authUser("nadie"), null);
    const file = await reader.download("tax-documents", "org 1/factura #1.pdf");
    assert.equal(file.contentType, "application/pdf");

    assert.ok(calls.length >= 6);
    for (const call of calls) assert.equal(call.method, "GET", call.url);
    const restCall = calls.find((call) => call.url.includes("/rest/v1/messages_v2"));
    assert.equal(restCall.headers["Accept-Profile"], "cw");
    assert.match(restCall.url, /order=organization_id\.asc%2Cid\.asc/);
    assert.ok(calls.some((call) => call.url.endsWith("/storage/v1/object/tax-documents/org%201/factura%20%231.pdf")));
});

test("la herramienta: escribe solo con --apply, nunca toca Postgres de producción y quita el TLS de la URL", () => {
    const source = readFileSync(join(ROOT, "scripts", "pruebas", "clonar-negocios.mjs"), "utf8");
    assert.match(source, /resolveScriptEnvironment\(\{ argv, writes: apply \}\)/);
    assert.match(source, /assertStagingDestination\(environment\)/);
    assert.match(source, /writeClone\(client, \{ \.\.\.writePlan, dryRun: true \}\)/, "el ensayo prueba la escritura y la deshace");
    assert.match(source, /from storage\.buckets where id = any/, "el ensayo comprueba los buckets de los archivos, que suben recién con --apply");
    assert.doesNotMatch(source, /production\.databaseUrl/);
    assert.equal(
        withoutSslParams("postgresql://u:p@aws-0-us-east-2.pooler.supabase.com:5432/postgres?sslmode=require&application_name=x"),
        "postgresql://u:p@aws-0-us-east-2.pooler.supabase.com:5432/postgres?application_name=x",
    );
});

// ── 6. La escritura, de verdad, en PGlite ───────────────────────────────────────────────────────────────

const ORG = "11111111-1111-4111-8111-111111111111";
const OTHER_ORG = "22222222-2222-4222-8222-222222222222";
const PROJECT = "33333333-3333-4333-8333-333333333333";
const REQUEST = "44444444-4444-4444-8444-444444444444";
const GONE_REQUEST = "55555555-5555-4555-8555-555555555555";
const OWNER = "66666666-6666-4666-8666-666666666666";
const STAFF = "77777777-7777-4777-8777-777777777777";

// El equipo de Simplia ya existe en pruebas (lo insertamos antes de crear el disparador que lanza, como
// pasaría en un proyecto real donde se registró antes).
const SCHEMA = `
create schema auth;
create schema cw;
create schema bre;
create function public.boom() returns trigger language plpgsql as $$ begin raise exception 'un disparador corrió'; end $$;

create table auth.users (
    instance_id uuid, id uuid primary key, aud text, role text, email text, encrypted_password text,
    email_confirmed_at timestamptz, raw_app_meta_data jsonb, raw_user_meta_data jsonb,
    created_at timestamptz, updated_at timestamptz, confirmation_token text, recovery_token text,
    email_change_token_new text, email_change text, is_sso_user boolean not null default false
);
insert into auth.users (id, email) values ('${STAFF}', 'staff@simplia.test');
create trigger on_auth_user_created before insert on auth.users for each row execute function public.boom();
create table auth.identities (
    provider_id text not null, user_id uuid not null references auth.users(id), identity_data jsonb not null,
    provider text not null, created_at timestamptz, updated_at timestamptz,
    email text generated always as (lower(identity_data ->> 'email')) stored,
    id uuid primary key default gen_random_uuid(), unique (provider_id, provider)
);

create table public.organizations (id uuid primary key, name text not null, created_by uuid references auth.users(id));
create trigger organizations_audit before insert on public.organizations for each row execute function public.boom();
create table public.organization_chatwoot_accounts (
    organization_id uuid primary key references public.organizations(id), chatwoot_account_id bigint not null,
    webhook_route_token uuid not null default gen_random_uuid(), webhook_routed_at timestamptz
);
create table public.subscription_plans (id uuid primary key default gen_random_uuid(), code text not null unique);
insert into public.subscription_plans (code) values ('growth');
create table public.organization_subscriptions (
    id uuid primary key, organization_id uuid not null references public.organizations(id),
    plan_id uuid not null references public.subscription_plans(id)
);
create table bre.projects (
    id uuid primary key, organization_id uuid not null references public.organizations(id),
    created_by uuid not null references auth.users(id), name text
);
create table public.qualification_requests (
    id uuid primary key, organization_id uuid not null references public.organizations(id),
    project_id uuid references bre.projects(id), conversation_id bigint not null, state jsonb, tags text[]
);
create table public.qualification_turns (
    id bigint generated always as identity primary key,
    request_id uuid not null references public.qualification_requests(id), note text
);
create table cw.label_catalog_v2 (
    organization_id uuid not null references public.organizations(id), title text not null,
    normalized_title text generated always as (lower(title)) stored, primary key (organization_id, title)
);
create table public.n8n_chat_histories (
    id bigserial primary key, organization_id uuid references public.organizations(id), session_id text, message jsonb
);
create table cw.n8n_chat_histories (like public.n8n_chat_histories including defaults);
alter table cw.n8n_chat_histories add primary key (id);
create table public.user_profiles (
    id uuid primary key references auth.users(id), email text, role text,
    current_organization_id uuid references public.organizations(id)
);
`;

/** Un plan chico, con las mismas reglas que TABLE_PLAN, para el esquema de juguete. */
const MINI_PLAN = {
    "public.organizations": { mode: "copy", scope: { by: "self", column: "id" } },
    "public.organization_chatwoot_accounts": TABLE_PLAN["public.organization_chatwoot_accounts"],
    "public.organization_subscriptions": { mode: "copy", scope: { by: "organization", column: "organization_id" } },
    "bre.projects": { mode: "copy", scope: { by: "organization", column: "organization_id" } },
    "public.qualification_requests": { mode: "copy", scope: { by: "organization", column: "organization_id" } },
    "public.qualification_turns": { mode: "copy", scope: { by: "parent", column: "request_id", parent: "public.qualification_requests", parentColumn: "id" } },
    "cw.label_catalog_v2": { mode: "copy", scope: { by: "organization", column: "organization_id" } },
    "public.n8n_chat_histories": { mode: "copy", scope: { by: "organization", column: "organization_id" } },
    "cw.n8n_chat_histories": { mode: "copy", scope: { by: "organization", column: "organization_id" } },
    "public.user_profiles": { mode: "copy", scope: { by: "user", column: "id" } },
};

/** Filas tal como las devuelve PostgREST de producción. */
const productionRows = () => new Map([
    ["public.organizations", [{ id: ORG, name: "Prodeseg Test", created_by: OWNER }]],
    ["public.organization_chatwoot_accounts", [{
        organization_id: ORG, chatwoot_account_id: 1, webhook_route_token: "99999999-9999-4999-8999-999999999999",
        webhook_routed_at: "2026-11-01T00:00:00+00:00",
    }]],
    ["public.organization_subscriptions", [{ id: "88888888-8888-4888-8888-888888888888", organization_id: ORG, plan_id: "prod-growth-id" }]],
    ["bre.projects", [{ id: PROJECT, organization_id: ORG, created_by: OWNER, name: "Asistente" }]],
    ["public.qualification_requests", [{
        id: REQUEST, organization_id: ORG, project_id: PROJECT, conversation_id: 115,
        state: { stage: "data", mentions: ["Plan A"] }, tags: ["a", "b"],
    }]],
    ["public.qualification_turns", [
        { id: 41, request_id: REQUEST, note: "primero" },
        { id: 42, request_id: GONE_REQUEST, note: "de una solicitud que no se copia" },
    ]],
    ["cw.label_catalog_v2", [{ organization_id: ORG, title: "Cita_Agendada", normalized_title: "cita_agendada" }]],
    ["public.n8n_chat_histories", [{ id: 7, organization_id: ORG, session_id: "p::115", message: { data: { content: "hola" } } }]],
    ["cw.n8n_chat_histories", [{ id: 900, organization_id: ORG, session_id: "p::115", message: { data: { content: "hola" } } }]],
    ["public.user_profiles", [
        { id: OWNER, email: "duena@negocio.test", role: "company_owner", current_organization_id: ORG },
        { id: STAFF, email: "staff@simplia.test", role: "platform_admin", current_organization_id: OTHER_ORG },
    ]],
]);

const productionUsers = [{
    id: OWNER, email: "duena@negocio.test", email_confirmed_at: "2026-10-01T00:00:00Z",
    app_metadata: { provider: "email" }, user_metadata: { full_name: "Dueña" },
    created_at: "2026-10-01T00:00:00Z", updated_at: "2026-10-02T00:00:00Z",
}];

test("PGlite: el catálogo ve generadas, identidad, secuencias (también la compartida) y llaves", async () => {
    const db = new PGlite();
    try {
        await db.exec(SCHEMA);
        const catalog = await readCatalog(db);
        const byTable = catalogOf(catalog);
        const turns = byTable.get("public.qualification_turns");
        assert.equal(turns.columns.find((c) => c.name === "id").identity, "a");
        assert.equal(byTable.get("cw.label_catalog_v2").columns.find((c) => c.name === "normalized_title").generated, true);
        assert.equal(byTable.get("public.n8n_chat_histories").columns.find((c) => c.name === "id").sequence, "public.n8n_chat_histories_id_seq");
        assert.equal(byTable.get("cw.n8n_chat_histories").columns.find((c) => c.name === "id").sequence, "n8n_chat_histories_id_seq",
            "la copia hecha con LIKE usa la secuencia de la original sin ser dueña");
        assert.deepEqual(turns.foreignKeys, [{ columns: ["request_id"], parent: "public.qualification_requests", parentColumns: ["id"] }]);
        assert.deepEqual(byTable.get("cw.label_catalog_v2").primaryKey, ["organization_id", "title"]);
        assert.deepEqual(planProblems(catalog, MINI_PLAN), []);
        const withoutSubscriptions = Object.fromEntries(
            Object.entries(MINI_PLAN).filter(([table]) => table !== "public.organization_subscriptions"),
        );
        assert.match(planProblems(catalog, withoutSubscriptions).join("\n"), /public\.organization_subscriptions: tabla de un negocio que el plan no decide/);
        const auth = await readAuthColumns(db);
        assert.ok(auth.users.includes("confirmation_token"));
        assert.ok(!auth.identities.includes("email"), "la columna generada de identities no se escribe");
    } finally {
        await db.close();
    }
});

test("PGlite: la copia entra completa, sin disparadores, y una falla no deja nada escrito", async () => {
    const db = new PGlite();
    try {
        await db.exec(SCHEMA);
        const catalog = await readCatalog(db);
        const catalogByTable = catalogOf(catalog);
        const now = "2026-12-09T12:00:00.000Z";

        const rowsByTable = productionRows();
        for (const [table, rows] of rowsByTable) rowsByTable.set(table, applyTransform(table, rows, now, MINI_PLAN));
        const users = requiredUsers({ rowsByTable, catalogByTable, baseUserIds: [OWNER, STAFF] });
        remapGlobalReferences({
            rowsByTable,
            catalogByTable,
            productionGlobals: new Map([["public.subscription_plans", [{ id: "prod-growth-id", code: "growth" }]]]),
            stagingGlobals: new Map([["public.subscription_plans", await readGlobalRows(db, "public.subscription_plans", ["code"])]]),
        });
        const outside = { "public.subscription_plans|id": await existingKeys(db, "public.subscription_plans", ["id"]) };
        const report = enforceIntegrity({
            rowsByTable,
            catalogByTable,
            outsideKeys: (parent, columns) => outside[`${parent}|${columns.join(",")}`] ?? new Set(),
            userIds: users.userIds,
        });
        assert.deepEqual(report.map((item) => [item.table, item.nulled, item.dropped]), [
            ["public.qualification_turns", 0, 1],
            ["public.user_profiles", 1, 0],
        ]);

        assert.deepEqual(await existingOrganizations(db, [ORG]), []);
        const presentUsers = await existingUsers(db, [...productionUsers, { id: STAFF, email: "staff@simplia.test" }]);
        assert.deepEqual([...presentUsers.present], [STAFF], "el equipo de Simplia ya estaba");
        assert.deepEqual(presentUsers.conflicts, []);
        const authColumns = await readAuthColumns(db);
        const plan = {
            tables: Object.keys(MINI_PLAN).map((table) => ({
                table,
                rows: rowsByTable.get(table),
                catalog: catalogByTable.get(table),
                onConflictDoNothing: MINI_PLAN[table].scope.by === "user",
            })),
            authUsers: productionUsers.map((user) => authUserRow(user, authColumns.users)),
            authIdentities: productionUsers.map((user) => authIdentityRow(user, authColumns.identities)),
            authColumns,
        };
        await writeClone(db, plan);

        const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
        assert.equal((await one("select name from public.organizations")).name, "Prodeseg Test", "el disparador de auditoría no corrió");
        const account = await one("select webhook_route_token::text as token, webhook_routed_at from public.organization_chatwoot_accounts");
        assert.notEqual(account.token, "99999999-9999-4999-8999-999999999999", "el token de ruta es nuevo");
        assert.equal(account.webhook_routed_at, null);
        const subscription = await one("select p.code from public.organization_subscriptions s join public.subscription_plans p on p.id = s.plan_id");
        assert.equal(subscription.code, "growth", "el plan apunta al id de pruebas");
        const request = await one("select state, tags, conversation_id from public.qualification_requests");
        assert.deepEqual([request.state, request.tags, Number(request.conversation_id)], [{ stage: "data", mentions: ["Plan A"] }, ["a", "b"], 115]);
        assert.deepEqual((await db.query("select id, note from public.qualification_turns")).rows.map((row) => [Number(row.id), row.note]), [[41, "primero"]]);
        assert.equal((await one("select normalized_title from cw.label_catalog_v2")).normalized_title, "cita_agendada");
        const owner = await one("select email, encrypted_password, confirmation_token, raw_user_meta_data from auth.users where id = $1", [OWNER]);
        assert.deepEqual([owner.email, owner.encrypted_password, owner.confirmation_token, owner.raw_user_meta_data.full_name],
            ["duena@negocio.test", "", "", "Dueña"], "sin contraseña, con los textos que GoTrue no acepta en null, y sin handle_new_user");
        assert.equal((await one("select email from auth.identities where user_id = $1", [OWNER])).email, "duena@negocio.test");
        const staffProfile = await one("select current_organization_id from public.user_profiles where id = $1", [STAFF]);
        assert.equal(staffProfile.current_organization_id, null, "su negocio actual no se copió");

        // Las secuencias quedan detrás de los ids copiados, también la compartida por LIKE.
        assert.equal(Number((await one("insert into public.qualification_turns (request_id, note) values ($1, 'nuevo') returning id", [REQUEST])).id), 42);
        const nextHistory = Number((await one("insert into public.n8n_chat_histories (session_id) values ('x') returning id")).id);
        assert.ok(nextHistory > 900, `la secuencia compartida pasa al máximo de las dos tablas (${nextHistory})`);

        // Una segunda copia del mismo negocio choca y no deja nada a medias.
        const before = Number((await one("select count(*) as n from public.qualification_turns")).n);
        await assert.rejects(writeClone(db, plan));
        assert.equal(Number((await one("select count(*) as n from public.qualification_turns")).n), before);
        assert.equal(Number((await one("select count(*) as n from public.organizations")).n), 1);
    } finally {
        await db.close();
    }
});

test("PGlite: el ensayo escribe de verdad y lo deshace; un CHECK que solo Postgres ve falla en el ensayo", async () => {
    const db = new PGlite();
    try {
        await db.exec(`
            create table public.checkout_intents (id text primary key, organization_id text);
            create table public.payment_intents (
                id text primary key,
                organization_id text,
                checkout_intent_id text references public.checkout_intents(id),
                billing_period_id text,
                constraint payment_intents_single_origin_check check (num_nonnulls(checkout_intent_id, billing_period_id) = 1)
            );
            create table public.counters (id bigserial primary key, note text);
        `);
        const catalogByTable = catalogOf(await readCatalog(db));
        const writePlanFor = (rowsByTable) => ({
            tables: ["public.checkout_intents", "public.payment_intents", "public.counters"].map((table) => ({
                table, rows: rowsByTable.get(table) ?? [], catalog: catalogByTable.get(table), onConflictDoNothing: false,
            })),
            authColumns: { catalog: [] },
        });
        const count = async (table) => Number((await db.query(`select count(*) as n from ${table}`)).rows[0].n);

        // El caso real: el checkout del pago no tiene negocio, así que no se leyó, y la referencia queda en null.
        const broken = new Map([
            ["public.checkout_intents", []],
            ["public.payment_intents", [{ id: "p1", organization_id: "org", checkout_intent_id: "sin-negocio", billing_period_id: null }]],
        ]);
        enforceIntegrity({ rowsByTable: broken, catalogByTable, outsideKeys: () => new Set(), userIds: [] });
        assert.equal(broken.get("public.payment_intents")[0].checkout_intent_id, null, "enforceIntegrity no conoce el CHECK");
        await assert.rejects(writeClone(db, { ...writePlanFor(broken), dryRun: true }), /payment_intents_single_origin_check/);

        // Con el checkout referenciado en la copia, el ensayo pasa y no deja nada, ni mueve una secuencia.
        const fixed = new Map([
            ["public.checkout_intents", [{ id: "sin-negocio", organization_id: null }]],
            ["public.payment_intents", [{ id: "p1", organization_id: "org", checkout_intent_id: "sin-negocio", billing_period_id: null }]],
            ["public.counters", [{ id: 500, note: "copiado" }]],
        ]);
        const tried = await writeClone(db, { ...writePlanFor(fixed), dryRun: true });
        assert.deepEqual(tried.map((item) => [item.table, item.rows]), [["public.checkout_intents", 1], ["public.payment_intents", 1], ["public.counters", 1]]);
        for (const table of ["public.checkout_intents", "public.payment_intents", "public.counters"]) assert.equal(await count(table), 0, `${table} quedó vacía`);
        const next = Number((await db.query("insert into public.counters (note) values ('nuevo') returning id")).rows[0].id);
        assert.equal(next, 1, "el ensayo no adelanta la secuencia (setval no se deshace con rollback)");
    } finally {
        await db.close();
    }
});

test("PGlite: un folio de texto con nextval (INV-000045) deja su secuencia detrás del número, y el ensayo prueba esa consulta", async () => {
    // La primera copia real (2026-12-12) falló al final con «COALESCE types text and integer cannot be matched»:
    // tax_documents.invoice_number y support_tickets.ticket_number son texto, con valor por defecto
    // 'INV-' || lpad(nextval(...)::text, 6, '0'), y la sincronización hacía max(texto) contra 0. El ensayo no lo vio
    // porque no corría esa consulta.
    const db = new PGlite();
    try {
        await db.exec(`
            create sequence public.tax_document_number_seq;
            create table public.tax_documents (
                id text primary key,
                invoice_number text not null default ('INV-' || lpad(nextval('public.tax_document_number_seq')::text, 6, '0'))
            );
        `);
        const catalogByTable = catalogOf(await readCatalog(db));
        const invoices = catalogByTable.get("public.tax_documents");
        assert.equal(invoices.columns.find((c) => c.name === "invoice_number").sequence, "tax_document_number_seq");
        const planFor = (catalog) => ({
            tables: [{
                table: "public.tax_documents",
                // El número del SRI (001-001-…) no tiene la forma prefijo + número: no empuja la secuencia.
                rows: [{ id: "a", invoice_number: "INV-000045" }, { id: "b", invoice_number: "001-001-000000123" }],
                catalog,
                onConflictDoNothing: false,
            }],
            authColumns: { catalog: [] },
        });
        const one = async (sql) => (await db.query(sql)).rows[0];

        // El ensayo corre la consulta de cada secuencia sin moverla: una secuencia que no existe falla ahí.
        const broken = { ...invoices, columns: invoices.columns.map((c) => (c.sequence ? { ...c, sequence: "public.no_existe_seq" } : c)) };
        await assert.rejects(writeClone(db, { ...planFor(broken), dryRun: true }), /no_existe_seq/);
        await writeClone(db, { ...planFor(invoices), dryRun: true });
        assert.equal(Number((await one("select count(*) as n from public.tax_documents")).n), 0);
        assert.equal((await one("select is_called from public.tax_document_number_seq")).is_called, false, "el ensayo no movió la secuencia");

        await writeClone(db, planFor(invoices));
        const next = await one("insert into public.tax_documents (id) values ('c') returning invoice_number");
        assert.equal(next.invoice_number, "INV-000046");
    } finally {
        await db.close();
    }
});

test("SQL: identidad «always» pide overriding; las generadas no se insertan; lotes por cantidad y tamaño", () => {
    const tableCatalog = {
        columns: [
            { name: "id", generated: false, identity: "a" },
            { name: "title", generated: false, identity: "" },
            { name: "lower_title", generated: true, identity: "" },
        ],
    };
    const columns = insertColumns([{ id: 1, title: "A", lower_title: "a" }], tableCatalog);
    assert.deepEqual(columns, ["id", "title"]);
    assert.equal(
        buildInsertSql("cw.t", tableCatalog, columns, { onConflictDoNothing: true }),
        'insert into "cw"."t" ("id", "title") overriding system value select "id", "title" '
        + 'from jsonb_populate_recordset(null::"cw"."t", $1::jsonb) on conflict do nothing',
    );
    assert.deepEqual(chunkRows([1, 2, 3, 4, 5].map((id) => ({ id })), { maxRows: 2 }).map((chunk) => chunk.length), [2, 2, 1]);
    assert.deepEqual(chunkRows([{ a: "x".repeat(50) }, { a: "y".repeat(50) }], { maxBytes: 80 }).map((chunk) => chunk.length), [1, 1]);
});
