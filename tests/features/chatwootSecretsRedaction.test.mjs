/**
 * Los secretos que Chatwoot le da a un token de administrador no llegan al navegador ni a cw.inboxes_v2.
 *
 * Hasta el 2026-12-11, `chatwoot-proxy` devolvía tal cual `GET /inboxes` (que la app pide al cargar) y
 * `chatwoot-sync` guardaba la bandeja entera en `cw.inboxes_v2.raw_payload`, que la RLS deja leer a todo el equipo:
 * el token permanente de WhatsApp Cloud de un negocio real lo podía leer un asesor o un visor
 * (docs/operacion/INCIDENTE_SECRETOS_EN_BANDEJAS_CHATWOOT_2026-12-11.md). Esta prueba fija:
 *   1. el helper quita cada clave secreta a cualquier profundidad y conserva lo que la app usa (`website_token`);
 *   2. `chatwoot-sync` y `chatwoot-proxy` lo usan en el único punto de salida;
 *   3. la migración limpia las filas viejas con la misma lista, y se comprueba en PGlite;
 *   4. la copia de negocios a pruebas tampoco los lleva.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { CHATWOOT_SECRET_KEYS, redactChatwootSecrets } = jiti("../../supabase/functions/_shared/chatwoot-secrets.ts");
const { applyTransform, scanForSecrets } = await import("../../scripts/pruebas/clone-plan.mjs");

const read = (relative) => readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8");

// Forma de lo que Chatwoot devuelve hoy a un administrador (claves vistas en producción el 2026-12-11), con
// valores inventados.
const FAKE_META_TOKEN = `EAA${"x".repeat(60)}`;
const whatsappInbox = () => ({
    id: 1,
    name: "WhatsApp",
    channel_type: "Channel::Whatsapp",
    website_token: "",
    reauthorization_required: false,
    provider_config: {
        api_key: FAKE_META_TOKEN,
        webhook_verify_token: "verificacion-inventada",
        phone_number_id: "123",
        business_account_id: "456",
        source: "embedded_signup",
    },
});
const widgetInbox = () => ({
    id: 2,
    name: "Sitio web",
    channel_type: "Channel::WebWidget",
    website_token: "token-publico-del-widget",
    hmac_token: "hmac-inventado",
    hmac_mandatory: false,
});
const apiInbox = () => ({ id: 3, name: "API", channel_type: "Channel::Api", secret: "secreto-inventado", hmac_token: "otro" });

const secretKeysIn = (value, found = []) => {
    if (Array.isArray(value)) value.forEach((item) => secretKeysIn(item, found));
    else if (value && typeof value === "object") {
        for (const [key, inner] of Object.entries(value)) {
            if (CHATWOOT_SECRET_KEYS.has(key)) found.push(key);
            secretKeysIn(inner, found);
        }
    }
    return found;
};

test("el helper quita los secretos a cualquier profundidad y conserva lo que la app usa", () => {
    const original = { payload: [whatsappInbox(), widgetInbox(), apiInbox()], meta: { nested: [{ access_token: "t" }] } };
    const snapshot = JSON.stringify(original);
    const redacted = redactChatwootSecrets(original);

    assert.deepEqual(secretKeysIn(redacted), []);
    assert.equal(JSON.stringify(original), snapshot, "no modifica lo que recibe");
    assert.deepEqual(redacted.payload[0].provider_config, { phone_number_id: "123", business_account_id: "456", source: "embedded_signup" });
    assert.equal(redacted.payload[1].website_token, "token-publico-del-widget", "website_token es público y la app lo usa");
    assert.equal(redacted.payload[1].hmac_mandatory, false);
    assert.equal(redacted.payload[2].channel_type, "Channel::Api");
    assert.equal(redactChatwootSecrets(null), null);
    assert.equal(redactChatwootSecrets("texto"), "texto");
    assert.ok(!CHATWOOT_SECRET_KEYS.has("website_token"));
});

test("chatwoot-sync guarda la bandeja sin secretos", () => {
    const source = read("../../supabase/functions/chatwoot-sync/index.ts");
    assert.match(source, /import \{ redactChatwootSecrets \} from "\.\.\/_shared\/chatwoot-secrets\.ts";/);
    assert.match(source, /raw_payload: redactChatwootSecrets\(inbox\),/);
    assert.doesNotMatch(source, /raw_payload: inbox,/);
});

test("chatwoot-proxy nunca devuelve una respuesta de Chatwoot sin limpiar", () => {
    const source = read("../../supabase/functions/chatwoot-proxy/index.ts");
    assert.match(source, /import \{ redactChatwootSecrets \} from "\.\.\/_shared\/chatwoot-secrets\.ts";/);
    assert.match(source, /jsonResponse\(\{ data: redactChatwootSecrets\(responseData\) \}/);
    assert.doesNotMatch(source, /\{ data: responseData \}/);
});

const MIGRATION = readdirSync(fileURLToPath(new URL("../../supabase/migrations/", import.meta.url)))
    .find((name) => name.endsWith("_redact_chatwoot_inbox_secrets.sql"));

test("la migración usa la misma lista de claves que el helper", () => {
    assert.ok(MIGRATION, "falta la migración que limpia cw.inboxes_v2");
    const sql = read(`../../supabase/migrations/${MIGRATION}`);
    const list = sql.match(/array\[([\s\S]*?)\]::text\[\]/);
    assert.ok(list, "la migración declara la lista con array[...]::text[]");
    const keys = [...list[1].matchAll(/'([a-z_]+)'/g)].map((match) => match[1]);
    assert.deepEqual([...keys].sort(), [...CHATWOOT_SECRET_KEYS].sort());
});

test("PGlite: la migración limpia las filas viejas y no toca las limpias", async () => {
    const db = new PGlite();
    await db.exec(`
        create schema cw;
        create table cw.inboxes_v2 (id int primary key, raw_payload jsonb);
    `);
    const rows = [
        [1, whatsappInbox()],
        [2, widgetInbox()],
        [3, apiInbox()],
        [4, { id: 4, name: "Telegram", channel_type: "Channel::Telegram", website_token: "" }],
        [5, { id: 5, provider_config: "no es un objeto", secret: "s" }],
    ];
    for (const [id, payload] of rows) {
        await db.query("insert into cw.inboxes_v2 values ($1, $2::jsonb)", [id, JSON.stringify(payload)]);
    }
    await db.query("insert into cw.inboxes_v2 values (6, null)");

    await db.exec(read(`../../supabase/migrations/${MIGRATION}`));

    const { rows: after } = await db.query("select id, raw_payload from cw.inboxes_v2 order by id");
    for (const row of after) assert.deepEqual(secretKeysIn(row.raw_payload), [], `fila ${row.id}`);
    assert.deepEqual(after[0].raw_payload.provider_config, { phone_number_id: "123", business_account_id: "456", source: "embedded_signup" });
    assert.equal(after[1].raw_payload.website_token, "token-publico-del-widget");
    assert.deepEqual(after[3].raw_payload, rows[3][1], "una fila sin secretos queda igual");
    assert.equal(after[4].raw_payload.provider_config, "no es un objeto");
    assert.equal(after[5].raw_payload, null);
    await db.close();
});

test("la copia de negocios a pruebas no lleva los secretos de las bandejas", () => {
    const rows = [whatsappInbox(), widgetInbox(), apiInbox()].map((payload) => ({ organization_id: "org", raw_payload: payload }));
    const copied = applyTransform("cw.inboxes_v2", rows, "2026-12-11T00:00:00Z");
    assert.equal(copied.length, 3);
    for (const row of copied) assert.deepEqual(secretKeysIn(row.raw_payload), []);
    assert.deepEqual(scanForSecrets(new Map([["cw.inboxes_v2", copied]])), []);
    assert.equal(rows[0].raw_payload.provider_config.api_key, FAKE_META_TOKEN, "no modifica lo leído de producción");
});
