/**
 * Pruebas y producción tienen siempre el mismo texto legal (decisión del dueño, 2026-12-23; docs/legal/README.md,
 * «Pruebas y producción, siempre iguales»). Publicar en /admin → Legal de un entorno lo copia al otro por
 * `legal-terms-sync`, y nunca se avisa a los clientes.
 *
 * Guarda:
 * - solo el otro entorno puede pedir una copia: firma HMAC del cuerpo y la hora, vieja = rechazada;
 * - el otro entorno es siempre el contrario: desde pruebas, producción; desde producción, nunca producción;
 * - copiar nunca sobrescribe ni retrocede: misma función SQL del editor, misma regla, idempotente;
 * - la copia no le escribe a nadie (ningún correo sale de este camino);
 * - el step-up de «Copiar a / Traer de» se ata al mismo payload en el navegador y en el servidor.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (relative) => readFileSync(path.join(root, relative), "utf8").replace(/\r\n/g, "\n");
const jiti = createJiti(import.meta.url);

const sync = jiti("../../supabase/functions/_shared/legal-terms-sync.ts");
const env = jiti("../../supabase/functions/_shared/environment.ts");
const editor = jiti("../../src/domain/legal/termsEditor.ts");
const { TERMS_ACCEPTANCE_CHECKBOX_TEXT } = jiti("../../supabase/functions/_shared/terms-acceptance.ts");

const withFakeDenoEnv = async (vars, fn) => {
    const previous = globalThis.Deno;
    globalThis.Deno = { env: { get: (name) => vars[name] } };
    try {
        return await fn();
    } finally {
        if (previous === undefined) delete globalThis.Deno;
        else globalThis.Deno = previous;
    }
};

const SECRET = "secreto-de-prueba-compartido";

test("la firma: el mismo secreto la valida; otro secreto, otro cuerpo o una hora vieja, no", async () => {
    const body = JSON.stringify({ action: "status", sourceEnvironment: "staging", targetEnvironment: "production" });
    const now = Date.now();
    const timestamp = String(now);
    const signature = await sync.signLegalSyncBody(SECRET, timestamp, body);
    assert.match(signature, /^[0-9a-f]{64}$/);
    assert.equal(await sync.verifyLegalSyncSignature(SECRET, timestamp, signature, body, now), true);
    assert.equal(await sync.verifyLegalSyncSignature(SECRET, timestamp, signature.toUpperCase(), body, now), true);
    assert.equal(await sync.verifyLegalSyncSignature("otro-secreto", timestamp, signature, body, now), false);
    assert.equal(await sync.verifyLegalSyncSignature(SECRET, timestamp, signature, `${body} `, now), false);
    assert.equal(await sync.verifyLegalSyncSignature(SECRET, timestamp, signature, body, now + 5 * 60 * 1000 + 1), false, "más de 5 min");
    assert.equal(await sync.verifyLegalSyncSignature(SECRET, timestamp, signature, body, now - 5 * 60 * 1000 - 1), false, "del futuro");
    assert.equal(await sync.verifyLegalSyncSignature("", timestamp, signature, body, now), false, "sin secreto, nunca");
    assert.equal(await sync.verifyLegalSyncSignature(SECRET, null, signature, body, now), false);
    assert.equal(await sync.verifyLegalSyncSignature(SECRET, timestamp, null, body, now), false);
    assert.equal(await sync.verifyLegalSyncSignature(SECRET, "12", signature, body, now), false);
});

test("la huella no cambia con \\r\\n ni con espacios al borde; sí con el título o el texto", async () => {
    const base = await sync.termsContentHash("Términos", "## 1. Objeto\n\nTexto.");
    assert.equal(await sync.termsContentHash(" Términos ", "\n## 1. Objeto\r\n\r\nTexto.  \n"), base);
    assert.notEqual(await sync.termsContentHash("Términos 2", "## 1. Objeto\n\nTexto."), base);
    assert.notEqual(await sync.termsContentHash("Términos", "## 1. Objeto\n\nTexto distinto."), base);
});

test("igual = misma versión y misma huella", () => {
    const local = { version: "1.2", contentHash: "a" };
    assert.equal(sync.comparePeerDocument(local, { version: "1.2", contentHash: "a" }), "same");
    assert.equal(sync.comparePeerDocument(local, { version: "1.2", contentHash: "b" }), "different");
    assert.equal(sync.comparePeerDocument(local, { version: "1.3", contentHash: "a" }), "different");
    assert.equal(sync.comparePeerDocument(local, null), "missing");
});

test("el otro entorno: desde pruebas siempre producción; desde producción nunca producción", async () => {
    await withFakeDenoEnv({ APP_ENV: "staging" }, () => {
        const peer = env.resolveLegalSyncPeer();
        assert.equal(peer.environment, "production");
        assert.equal(env.isProductionHost(peer.url), true);
        assert.match(peer.url, /\/functions\/v1\/legal-terms-sync$/);
    });
    await withFakeDenoEnv({ APP_ENV: "staging", LEGAL_SYNC_PEER_URL: "https://otro.supabase.co/functions/v1/legal-terms-sync" }, () => {
        assert.throws(() => env.resolveLegalSyncPeer(), env.EnvironmentConfigError, "desde pruebas no se copia a otro proyecto");
    });
    await withFakeDenoEnv({}, () => assert.equal(env.resolveLegalSyncPeer(), null, "producción sin variable no copia a ningún lado"));
    await withFakeDenoEnv({ LEGAL_SYNC_PEER_URL: "https://pruebas-ref.supabase.co/functions/v1/legal-terms-sync/" }, () => {
        assert.deepEqual(env.resolveLegalSyncPeer(), { url: "https://pruebas-ref.supabase.co/functions/v1/legal-terms-sync", environment: "staging" });
    });
    await withFakeDenoEnv({ LEGAL_SYNC_PEER_URL: "https://imfgvtcqisknzuyzhsur.supabase.co/functions/v1/legal-terms-sync" }, () => {
        assert.throws(() => env.resolveLegalSyncPeer(), env.EnvironmentConfigError, "producción no se copia a sí misma");
    });
});

test("la llamada al otro entorno va firmada y nunca lanza", async () => {
    const requests = [];
    const respond = (status, payload) => async (url, init) => {
        requests.push({ url, init });
        return new Response(typeof payload === "string" ? payload : JSON.stringify(payload), { status });
    };
    await withFakeDenoEnv({ APP_ENV: "staging" }, async () => {
        const result = await sync.callLegalSyncPeer("status", {}, respond(200, { ok: true }));
        assert.equal(result.ok, false);
        assert.equal(result.reason, "not_configured", "sin secreto no sale nada");
        assert.equal(requests.length, 0);
    });
    await withFakeDenoEnv({ APP_ENV: "staging", LEGAL_SYNC_SECRET: SECRET }, async () => {
        const ok = await sync.callLegalSyncPeer("status", {}, respond(200, { ok: true, documents: [] }));
        assert.equal(ok.ok, true);
        const { init } = requests.at(-1);
        const body = String(init.body);
        assert.deepEqual(JSON.parse(body), { action: "status", sourceEnvironment: "staging", targetEnvironment: "production" });
        assert.equal(await sync.verifyLegalSyncSignature(
            SECRET,
            init.headers[sync.LEGAL_SYNC_TIMESTAMP_HEADER],
            init.headers[sync.LEGAL_SYNC_SIGNATURE_HEADER],
            body,
        ), true, "el otro entorno valida la firma con el mismo secreto");

        const missing = await sync.callLegalSyncPeer("status", {}, respond(404, { code: "NOT_FOUND", message: "Requested function was not found" }));
        assert.equal(missing.reason, "not_deployed", "producción todavía sin la función");
        assert.match(missing.message, /Producción todavía no tiene/);

        const rejected = await sync.callLegalSyncPeer("publish", {}, respond(409, { ok: false, error: "Producción ya tiene la versión 1.4" }));
        assert.equal(rejected.reason, "rejected");
        assert.equal(rejected.status, 409);
        assert.match(rejected.message, /ya tiene la versión 1\.4/);

        const offline = await sync.callLegalSyncPeer("status", {}, async () => { throw new Error("ECONNREFUSED"); });
        assert.equal(offline.reason, "unreachable");
    });
});

const CONTRACT = `## 1. Objeto\n\nTexto. ${TERMS_ACCEPTANCE_CHECKBOX_TEXT}\n\n## 2. Pagos\n\nMás.`;

const fakeDatabase = (current) => {
    const calls = [];
    return {
        calls,
        readActive: async (code) => {
            calls.push({ op: "readActive", code });
            return { data: current, error: null };
        },
        publish: async (args) => {
            calls.push({ op: "publish", args });
            return { data: { id: "nuevo-id", version: args.p_version }, error: null };
        },
    };
};

const incoming = (overrides = {}) => ({
    code: "simplialeads-mvp",
    version: "1.3",
    title: "Términos",
    contentMd: `${CONTRACT}\n\nUn párrafo nuevo.`,
    reason: "Se aclara el pago",
    sourceEnvironment: "staging",
    sourceDocumentId: "id-en-pruebas",
    sourcePublishedBy: "simplia@example.com",
    actorUserId: null,
    ...overrides,
});

test("copiar publica con la función del editor, con el origen y sin actor", async () => {
    const database = fakeDatabase({ id: "vigente", version: "1.2", title: "Términos", content_md: CONTRACT });
    const result = await sync.applySyncedTermsDocument(database, incoming());
    assert.equal(result.ok, true);
    assert.equal(result.status, "published");
    assert.equal(result.previousVersion, "1.2");
    const publish = database.calls.find((call) => call.op === "publish").args;
    assert.equal(publish.p_base_document_id, "vigente", "archiva la vigente, nunca sobrescribe");
    assert.equal(publish.p_actor, null);
    assert.deepEqual(publish.p_origin, { environment: "staging", document_id: "id-en-pruebas", version: "1.3", published_by: "simplia@example.com" });
    assert.match(publish.p_reason, /^Copiada desde pruebas: Se aclara el pago$/);
    assert.equal(publish.p_content_md.includes("\r"), false);
});

test("copiar lo que ya rige no hace nada; una versión igual o menor se rechaza; la regla del editor manda", async () => {
    const text = `${CONTRACT}\n\nUn párrafo nuevo.`;
    const same = fakeDatabase({ id: "vigente", version: "1.3", title: "Términos", content_md: `${text}\n` });
    const unchanged = await sync.applySyncedTermsDocument(same, incoming({ contentMd: text.replace(/\n/g, "\r\n") }));
    assert.deepEqual([unchanged.ok, unchanged.status], [true, "unchanged"]);
    assert.equal(same.calls.some((call) => call.op === "publish"), false);

    const newer = fakeDatabase({ id: "vigente", version: "1.4", title: "Términos", content_md: CONTRACT });
    const older = await sync.applySyncedTermsDocument(newer, incoming());
    assert.deepEqual([older.ok, older.status], [false, 409]);
    assert.match(older.error, /Producción ya tiene la versión 1\.4/);
    assert.equal(newer.calls.some((call) => call.op === "publish"), false, "nunca retrocede");

    const sameNumber = fakeDatabase({ id: "vigente", version: "1.3", title: "Términos", content_md: CONTRACT });
    assert.equal((await sync.applySyncedTermsDocument(sameNumber, incoming())).status, 409, "mismo número con otro texto");

    const withoutPhrase = fakeDatabase({ id: "vigente", version: "1.2", title: "Términos", content_md: CONTRACT });
    const broken = await sync.applySyncedTermsDocument(withoutPhrase, incoming({ contentMd: "## 1. Objeto\n\nSin la frase." }));
    assert.deepEqual([broken.ok, broken.status], [false, 400]);
    assert.match(broken.error, /frase de la casilla/);

    const unknown = await sync.applySyncedTermsDocument(fakeDatabase(null), incoming({ code: "otro" }));
    assert.equal(unknown.status, 400);
    const empty = await sync.applySyncedTermsDocument(fakeDatabase(null), incoming());
    assert.equal(empty.status, 404, "sin versión vigente allá no se crea la primera por aquí");
});

test("el mismo texto con una versión más nueva se copia: si no, los dos entornos quedarían distintos para siempre", async () => {
    // Allá se publicó la 1.3 sin tocar el texto (por ejemplo, solo para igualar números); aquí rige la 1.2.
    const here = fakeDatabase({ id: "vigente", version: "1.2", title: "Términos", content_md: CONTRACT });
    const result = await sync.applySyncedTermsDocument(here, incoming({ contentMd: CONTRACT }));
    assert.deepEqual([result.ok, result.status, result.version], [true, "published", "1.3"]);
    assert.equal(here.calls.filter((call) => call.op === "publish").length, 1);

    // El editor sigue exigiendo un cambio: igualar versiones solo se hace copiando.
    const draft = { code: "simplialeads-mvp", version: "1.3", title: "Términos", contentMd: CONTRACT, reason: "Sin cambios" };
    const current = { version: "1.2", title: "Términos", contentMd: CONTRACT };
    assert.match(editor.termsDraftError(draft, current, TERMS_ACCEPTANCE_CHECKBOX_TEXT), /No hay cambios/);
    assert.equal(editor.termsDraftError(draft, current, TERMS_ACCEPTANCE_CHECKBOX_TEXT, { allowSameText: true }), null);
    // Y permitir el mismo texto no relaja ninguna otra regla.
    assert.match(
        editor.termsDraftError({ ...draft, contentMd: "## 1. Objeto\n\nSin la frase." }, { ...current, contentMd: "## 1. Objeto\n\nSin la frase." }, TERMS_ACCEPTANCE_CHECKBOX_TEXT, { allowSameText: true }),
        /frase de la casilla/,
    );
});

test("«Sí, igualar» no deja que Radix cierre el diálogo: si lo cierra, se borra la solicitud y el código nunca se pide", () => {
    const panel = read("src/features/admin/ui/legal/LegalDocumentsPanel.tsx");
    const action = panel.match(/<AlertDialogAction onClick=\{(.*?)\}>Sí, igualar<\/AlertDialogAction>/);
    assert.ok(action, "existe el botón «Sí, igualar»");
    assert.match(action[1], /preventDefault\(\)/, "el clic evita el cierre automático de Radix");
    // El diálogo de confirmación borra la solicitud al cerrarse: por eso el clic no puede cerrarlo.
    assert.match(panel, /onOpenChange=\{\(open\) => \{ if \(!open\) setSyncRequest\(null\); \}\}/);
});

test("la función que recibe: firma antes que nada, solo para este entorno, y no le escribe a nadie", () => {
    const fn = read("supabase/functions/legal-terms-sync/index.ts");
    const verify = fn.indexOf("verifyLegalSyncSignature(");
    assert.ok(verify > 0);
    assert.ok(verify < fn.indexOf("JSON.parse(raw)"), "valida la firma antes de leer el cuerpo");
    assert.ok(verify < fn.indexOf("createClient<Database>"), "y antes de tocar la base");
    assert.match(fn, /if \(!signed\) return json\(\{ ok: false, error: "Firma inválida\." \}, 401\);/);
    assert.match(fn, /body\.targetEnvironment !== here \|\| body\.sourceEnvironment !== source/);
    assert.match(fn, /actorUserId: null/);
    for (const file of ["supabase/functions/legal-terms-sync/index.ts", "supabase/functions/_shared/legal-terms-sync.ts"]) {
        assert.doesNotMatch(read(file), /ses-email|staging-email-guard|sendEmail|guardOutgoingEmail|notify/i, `${file}: copiar no avisa a nadie`);
    }
});

test("organization-integrations-api: copiar exige la capacidad legal y un step-up atado al mismo payload que el navegador", () => {
    const server = read("supabase/functions/organization-integrations-api/index.ts");
    assert.match(server, /admin_sync_terms_document: \["manage_legal_documents"\]/);
    const block = server.slice(server.indexOf('action === "admin_sync_terms_document"'));
    const stepUp = block.indexOf("requireVerifiedStepUp(");
    assert.ok(stepUp > 0);
    assert.match(block.slice(stepUp, stepUp + 400), /actionType: "sync_terms_document"[\s\S]*payload: \{ code, direction, version, contentHash \}/);
    assert.ok(stepUp < block.indexOf('callLegalSyncPeer("publish"'), "copia después del step-up");
    assert.ok(stepUp < block.indexOf("applySyncedTermsDocument("), "trae después del step-up");

    const client = read("src/infrastructure/supabase/LegalDocumentsAdminClient.ts");
    assert.match(client, /syncTermsStepUpPayload = \(input: SyncTermsInput\) => \(\{\n\s+code: input\.code,\n\s+direction: input\.direction,\n\s+version: input\.version,\n\s+contentHash: input\.contentHash,\n\s*\}\)/);
    assert.match(read("src/features/admin/ui/legal/LegalDocumentsPanel.tsx"), /actionType: "sync_terms_document"/);

    const publish = server.slice(server.indexOf('action === "admin_publish_terms_document"'), server.indexOf('action === "admin_sync_terms_document"'));
    assert.ok(publish.indexOf('callLegalSyncPeer("status")') < publish.indexOf("requireVerifiedStepUp("), "antes de publicar, mira que el otro no tenga ya esa versión");
    assert.ok(publish.indexOf('.rpc("admin_publish_terms_document"') < publish.indexOf('callLegalSyncPeer("publish"'), "publica aquí y después copia");
});

test("la migración: la función de publicar recibe el origen y solo la ejecuta service_role", () => {
    const sql = read("supabase/migrations/20261223150000_terms_sync_origin.sql");
    assert.match(sql, /drop function if exists public\.admin_publish_terms_document\(text, uuid, text, text, text, text, uuid\);/);
    assert.match(sql, /p_origin jsonb default null/);
    assert.match(sql, /jsonb_build_object\('synced_from', p_origin\)/);
    assert.match(sql, /- 'synced_from'\)/, "una versión no hereda el origen de la anterior");
    assert.match(sql, /revoke all on function public\.admin_publish_terms_document\(text, uuid, text, text, text, text, uuid, jsonb\) from public, anon, authenticated;/);
    assert.match(sql, /grant execute on function public\.admin_publish_terms_document\(text, uuid, text, text, text, text, uuid, jsonb\) to service_role;/);
    assert.match(sql, /if coalesce\(auth\.role\(\), ''\) <> 'service_role' then/);
});

test("cada documento dice para qué sirve y quién lo acepta; la versión propuesta no choca con el otro entorno", () => {
    for (const document of editor.EDITABLE_TERMS_DOCUMENTS) {
        assert.ok(document.purpose.length > 40, `${document.code}: para qué sirve`);
        assert.ok(document.acceptedWhen.length > 20, `${document.code}: quién lo acepta`);
    }
    assert.equal(editor.nextTermsVersionAfter("1.2", "1.4"), "1.5");
    assert.equal(editor.nextTermsVersionAfter("1.9", "1.2"), "1.10");
    assert.equal(editor.nextTermsVersionAfter("1.2", null), "1.3");
    assert.equal(editor.nextTermsVersionAfter(undefined, "x"), "1.0");
    const panel = read("src/features/admin/ui/legal/LegalDocumentsPanel.tsx");
    assert.match(panel, /entry\.purpose/);
    assert.match(panel, /entry\.acceptedWhen/);
    assert.match(panel, /No se avisa a los clientes\./);
});
