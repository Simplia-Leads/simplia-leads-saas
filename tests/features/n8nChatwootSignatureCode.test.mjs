/**
 * El nodo VERIFY_CHATWOOT_SIGNATURE de n8n calcula HMAC-SHA256 en JS puro
 * (el sandbox no tiene `crypto`). Este test ejecuta EXACTAMENTE ese código —
 * el mismo string que se despliega— con $/$input simulados y lo compara con
 * node:crypto, incluido un cuerpo con acentos/HTML y una clave de más de 64
 * bytes (rama que hashea la clave). Si el HMAC puro estuviera mal, al pasar a
 * ENFORCE = true el bot rechazaría TODOS los mensajes.
 */
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { VERIFY_SIGNATURE_CODE } from "../../scripts/n8n/chatwoot-signature-code.mjs";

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

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
const runNode = ({ secret, headers, rawBody, enforce = false }) => {
    const code = enforce ? VERIFY_SIGNATURE_CODE.replace("const ENFORCE = false;", "const ENFORCE = true;") : VERIFY_SIGNATURE_CODE;
    const nodes = {
        "Resolve Business": { json: { chatwoot_bot_webhook_secret: secret, project_id: "p" } },
        Webhook: { json: { headers } },
        CAPTURE_RAW_BODY: { json: { rawBody } },
    };
    const $ = (name) => ({ first: () => nodes[name] });
    const $input = { first: () => ({ json: { project_id: "p" } }) };
    return new AsyncFunction("$", "$input", code)($, $input);
};

const sign = (secret, timestamp, raw) => `sha256=${createHmac("sha256", secret).update(`${timestamp}.${raw}`).digest("hex")}`;
const now = () => String(Math.floor(Date.now() / 1000));
const RAW = '{"event":"message_created","content":"¿Tienen citas mañana? <b>ñandú</b> 😀","account":{"id":1}}';

await test("firma correcta -> valid", async () => {
    const ts = now();
    const [out] = await runNode({ secret: "s3cr3t", headers: { "x-chatwoot-signature": sign("s3cr3t", ts, RAW), "x-chatwoot-timestamp": ts }, rawBody: RAW });
    assert.equal(out.json.signature_status, "valid");
    assert.equal(out.json.signature_timestamp_stale, false);
    assert.equal(out.json.project_id, "p", "debe dejar pasar el item intacto");
});

await test("clave de más de 64 bytes (se hashea) -> valid", async () => {
    const ts = now();
    const longKey = "k".repeat(100) + "ñ";
    const [out] = await runNode({ secret: longKey, headers: { "x-chatwoot-signature": sign(longKey, ts, RAW), "x-chatwoot-timestamp": ts }, rawBody: RAW });
    assert.equal(out.json.signature_status, "valid");
});

await test("cuerpo alterado -> invalid", async () => {
    const ts = now();
    const [out] = await runNode({ secret: "s3cr3t", headers: { "x-chatwoot-signature": sign("s3cr3t", ts, RAW), "x-chatwoot-timestamp": ts }, rawBody: RAW.replace("mañana", "manana") });
    assert.equal(out.json.signature_status, "invalid");
});

await test("sin secreto / sin headers / sin cuerpo -> estados explícitos", async () => {
    assert.equal((await runNode({ secret: "", headers: {}, rawBody: RAW }))[0].json.signature_status, "no_secret");
    assert.equal((await runNode({ secret: "s", headers: {}, rawBody: RAW }))[0].json.signature_status, "missing_headers");
    assert.equal((await runNode({ secret: "s", headers: { "x-chatwoot-signature": "sha256=x", "x-chatwoot-timestamp": now() }, rawBody: "" }))[0].json.signature_status, "no_raw_body");
});

await test("modo solo-registro no bloquea; ENFORCE sí", async () => {
    const ts = now();
    const bad = { secret: "s3cr3t", headers: { "x-chatwoot-signature": "sha256=deadbeef", "x-chatwoot-timestamp": ts }, rawBody: RAW };
    const [out] = await runNode(bad);
    assert.equal(out.json.signature_status, "invalid");
    await assert.rejects(runNode({ ...bad, enforce: true }), /firma no válida/);
});

await test("timestamp viejo se marca y, con ENFORCE, se rechaza", async () => {
    const old = String(Math.floor(Date.now() / 1000) - 3600);
    const input = { secret: "s3cr3t", headers: { "x-chatwoot-signature": sign("s3cr3t", old, RAW), "x-chatwoot-timestamp": old }, rawBody: RAW };
    const [out] = await runNode(input);
    assert.equal(out.json.signature_status, "valid");
    assert.equal(out.json.signature_timestamp_stale, true);
    await assert.rejects(runNode({ ...input, enforce: true }), /fuera de ventana/);
});
