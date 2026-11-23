/**
 * Envío de las Campañas por correo: el MIME que reciben Gmail y Graph, la
 * clasificación de errores del proveedor y el enlace de baja firmado.
 * Doc: docs/campaigns/CAMPANAS_POR_CORREO.md §6 y §7.
 *
 * Por qué existe: un encabezado mal armado no da error en ningún gate local, y
 * en producción significa correos con el asunto roto, sin botón de baja, o un
 * nombre de remitente que abre otro encabezado (inyección).
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const mime = jiti("../../supabase/functions/_shared/email-mime.ts");
const unsubscribe = jiti("../../supabase/functions/_shared/campaign-unsubscribe.ts");

const results = [];
const test = (name, fn) => results.push(Promise.resolve().then(fn).then(
    () => console.log(`ok - ${name}`),
    (error) => {
        console.error(`not ok - ${name}`);
        console.error(error);
        process.exitCode = 1;
    },
));

const decodePart = (message, contentType) => {
    const start = message.indexOf(`Content-Type: ${contentType}`);
    const body = message.slice(message.indexOf("\r\n\r\n", start) + 4, message.indexOf("\r\n--", start));
    return Buffer.from(body.replace(/\r\n/g, ""), "base64").toString("utf8");
};

const baseMessage = {
    fromName: "Clínica Buena Vida",
    fromAddress: "ventas@clinica.com",
    to: "ana@ejemplo.com",
    replyTo: "agenda@clinica.com",
    subject: "Hola Ana, ¿agendamos tu revisión? 🦷",
    html: "<p>Hola <strong>Ana</strong></p>",
    text: "Hola Ana",
    listUnsubscribeUrl: "https://abc.supabase.co/functions/v1/campaign-email-unsubscribe?t=x.y",
    boundary: "sl_test",
};

test("buildMimeMessage arma los encabezados de una campaña", () => {
    const message = mime.buildMimeMessage(baseMessage);
    const [headers] = message.split("\r\n\r\n");
    assert.match(headers, /^MIME-Version: 1\.0\r\n/);
    assert.match(headers, /\r\nFrom: =\?UTF-8\?B\?[A-Za-z0-9+/=]+\?= <ventas@clinica\.com>\r\n/);
    assert.match(headers, /\r\nTo: <ana@ejemplo\.com>\r\n/);
    assert.match(headers, /\r\nReply-To: <agenda@clinica\.com>\r\n/);
    assert.match(headers, /\r\nList-Unsubscribe: <https:\/\/abc\.supabase\.co\/functions\/v1\/campaign-email-unsubscribe\?t=x\.y>\r\n/);
    assert.match(headers, /\r\nList-Unsubscribe-Post: List-Unsubscribe=One-Click\r\n/);
    assert.match(headers, /Content-Type: multipart\/alternative; boundary="sl_test"$/);
    assert.equal(decodePart(message, 'text/plain; charset="UTF-8"'), "Hola Ana");
    assert.equal(decodePart(message, 'text/html; charset="UTF-8"'), "<p>Hola <strong>Ana</strong></p>");
    assert.match(message, /--sl_test--\r\n$/);
});

test("el asunto en UTF-8 se decodifica igual y ninguna palabra pasa de 75 caracteres", () => {
    const encoded = mime.encodeHeaderWords(baseMessage.subject);
    const words = encoded.split("\r\n ");
    for (const word of words) assert.ok(word.length <= 75, word);
    const decoded = words.map((word) => Buffer.from(word.replace(/^=\?UTF-8\?B\?|\?=$/g, ""), "base64").toString("utf8")).join("");
    assert.equal(decoded, baseMessage.subject);
    assert.equal(mime.encodeHeaderWords("Promo de noviembre"), "Promo de noviembre", "el ASCII simple se deja tal cual");
});

test("un nombre o asunto con saltos de línea no abre otro encabezado", () => {
    const message = mime.buildMimeMessage({ ...baseMessage, fromName: "Clínica\r\nBcc: espia@malo.com", subject: "Hola\r\nBcc: espia@malo.com" });
    const [headers] = message.split("\r\n\r\n");
    assert.doesNotMatch(headers, /\r\nBcc:/i);
});

test("sin cuenta conocida se omite From; un Reply-To o destinatario inválido no entra", () => {
    const message = mime.buildMimeMessage({ ...baseMessage, fromAddress: null, replyTo: "no es correo" });
    const [headers] = message.split("\r\n\r\n");
    assert.doesNotMatch(headers, /\r\nFrom:/);
    assert.doesNotMatch(headers, /\r\nReply-To:/);
    assert.throws(() => mime.buildMimeMessage({ ...baseMessage, to: "ana@ejemplo.com>\r\nBcc: x@y.com" }));
});

test("sin URL https no hay List-Unsubscribe (la prueba al propio buzón no lo lleva)", () => {
    const [headers] = mime.buildMimeMessage({ ...baseMessage, listUnsubscribeUrl: null }).split("\r\n\r\n");
    assert.doesNotMatch(headers, /List-Unsubscribe/);
});

test("base64UrlUtf8 produce el formato `raw` de Gmail", () => {
    const encoded = mime.base64UrlUtf8("¿Sí? >>>???");
    assert.doesNotMatch(encoded, /[+/=]/);
    assert.equal(Buffer.from(encoded, "base64url").toString("utf8"), "¿Sí? >>>???");
});

test("classifyMailboxError separa lo que pausa de lo que se reintenta", () => {
    const cases = [
        ["google", 400, '{"error":"invalid_grant","error_description":"Token has been expired or revoked."}', "auth"],
        ["microsoft", 400, '{"error":"invalid_client","error_description":"AADSTS7000222: The provided client secret keys are expired."}', "auth"],
        ["google", 401, "", "auth"],
        ["google", 403, '{"error":{"errors":[{"reason":"dailyLimitExceeded"}]}}', "daily"],
        ["google", 429, '{"error":{"errors":[{"reason":"userRateLimitExceeded"}]}}', "rate"],
        ["microsoft", 429, "ApplicationThrottled", "rate"],
        ["google", 403, "Gmail API has not been used in project 123 before or it is disabled.", "blocked"],
        ["microsoft", 403, '{"error":{"code":"ErrorMessageSubmissionBlocked"}}', "blocked"],
        ["microsoft", 403, '{"error":{"code":"ErrorAccessDenied","message":"Access is denied."}}', "auth"],
        ["google", 400, '{"error":{"message":"Invalid To header"}}', "invalid_recipient"],
        ["microsoft", 400, '{"error":{"code":"ErrorInvalidRecipients"}}', "invalid_recipient"],
        ["google", 503, "backend error", "transient"],
        ["microsoft", 400, '{"error":{"code":"ErrorSomethingNew"}}', "other"],
    ];
    for (const [provider, status, body, expected] of cases) {
        assert.equal(mime.classifyMailboxError(provider, status, body), expected, `${provider} ${status} ${body}`);
    }
});

const RECIPIENT = "0b8f2c1e-1f4a-4c55-9d3e-7a1b2c3d4e5f";

test("el token de baja se verifica solo con el mismo secreto y destinatario", async () => {
    const token = await unsubscribe.signCampaignUnsubscribeToken(RECIPIENT, "secreto-de-prueba");
    assert.match(token, /^[0-9a-f-]{36}\.[0-9a-f]{64}$/);
    assert.equal(await unsubscribe.verifyCampaignUnsubscribeToken(token, "secreto-de-prueba"), RECIPIENT);
    assert.equal(await unsubscribe.verifyCampaignUnsubscribeToken(token, "otro-secreto"), null);
    const forged = `0b8f2c1e-1f4a-4c55-9d3e-7a1b2c3d4e60.${token.split(".")[1]}`;
    assert.equal(await unsubscribe.verifyCampaignUnsubscribeToken(forged, "secreto-de-prueba"), null);
    assert.equal(await unsubscribe.verifyCampaignUnsubscribeToken("basura", "secreto-de-prueba"), null);
    await assert.rejects(() => unsubscribe.signCampaignUnsubscribeToken(RECIPIENT, ""));
});

test("los enlaces de baja: página /baja de la app y POST directo a la función", () => {
    const links = unsubscribe.buildCampaignUnsubscribeLinks("a.b", "https://simplialeads.com/", "https://abc.supabase.co");
    assert.equal(links.pageUrl, "https://simplialeads.com/baja?t=a.b");
    assert.equal(links.oneClickUrl, "https://abc.supabase.co/functions/v1/campaign-email-unsubscribe?t=a.b");
});

await Promise.all(results);
