// Código de los dos nodos Code que verifican la firma HMAC del webhook
// "SimpliaLeads Bot" (Chatwoot -> n8n). Vive aquí, y no solo dentro del JSON
// del workflow, para que tests/features/n8nChatwootSignatureCode.test.mjs lo
// ejecute contra node:crypto antes de desplegarlo.
//
// Hallazgos del spike del 2026-09-24 (workflow desechable, ver
// docs/operacion/INCIDENTE_COLISION_ACCOUNT_ID_2026-09-24.md §5):
//  - Chatwoot self-hosted SÍ manda x-chatwoot-signature (sha256=<hex>) y
//    x-chatwoot-timestamp.
//  - El Webhook con options.rawBody = true conserva json.body igual y agrega
//    los bytes EXACTOS en binary.data (solo legibles con getBinaryDataBuffer
//    desde el nodo que recibe ese item).
//  - En el sandbox del Code node no existe `crypto` (ni crypto.subtle): el
//    HMAC-SHA256 va en JS puro, igual que el SHA-256 de `payload Meta CAPI`.
//
// Mismo esquema que verifyChatwootSignature (chatwoot-label-webhook):
// HMAC-SHA256(secret, `${timestamp}.${rawBody}`) en hex, header "sha256=<hex>".

/** Justo después del Webhook: pasa los bytes crudos a json.rawBody. */
export const CAPTURE_RAW_BODY_CODE = `// Firma del webhook (incidente 2026-09-24): el Webhook tiene rawBody activado.
// Aquí se leen los bytes EXACTOS que firmó Chatwoot; json.body sigue igual.
const item = $input.first();
let rawBody = '';
try {
  rawBody = (await this.helpers.getBinaryDataBuffer(0, 'data')).toString('utf8');
} catch (error) {
  rawBody = '';
}
return [{ json: { ...item.json, rawBody } }];
`;

/**
 * Tras resolver el negocio: verifica la firma con su secreto.
 *
 * Este es el código de PROVISIONAMIENTO (n8n_add_chatwoot_signature_check.mjs
 * lo usa para crear el nodo en un workflow nuevo) — por eso arranca con
 * ENFORCE = false, modo solo-registro: anota signature_status en la ejecución
 * sin bloquear nada, hasta confirmar con tráfico real que da 'valid' de forma
 * consistente (runbook en el post-mortem, §5/§7). citas/reuniones YA pasaron
 * ese periodo y tienen ENFORCE = true en vivo desde el 2026-09-28
 * (scripts/n8n_set_signature_enforce.mjs, sin tocar este archivo) — un
 * workflow nuevo debe repetir el mismo periodo de observación antes de
 * exigirla, no heredarla ya activa.
 */
export const VERIFY_SIGNATURE_CODE = `// Verificación HMAC del webhook del bot (incidente 2026-09-24).
// ENFORCE = true bloquea (lanza y alerta a Technical Support) un webhook cuya
// firma no sea 'valid' o cuyo timestamp esté fuera de ventana; false solo
// anota signature_status sin bloquear (modo solo-registro). Runbook completo
// en docs/operacion/INCIDENTE_COLISION_ACCOUNT_ID_2026-09-24.md §5/§7.
const ENFORCE = false;
const MAX_SKEW_SECONDS = 300;

function utf8Bytes(text) {
  if (typeof TextEncoder !== 'undefined') return Array.from(new TextEncoder().encode(text));
  const bytes = [];
  for (const ch of unescape(encodeURIComponent(text))) bytes.push(ch.charCodeAt(0));
  return bytes;
}

function sha256Bytes(message) {
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const bytes = message.slice();
  const bitLength = message.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  const high = Math.floor(bitLength / 0x100000000);
  const low = bitLength >>> 0;
  bytes.push((high >>> 24) & 255, (high >>> 16) & 255, (high >>> 8) & 255, high & 255);
  bytes.push((low >>> 24) & 255, (low >>> 16) & 255, (low >>> 8) & 255, low & 255);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  const W = new Array(64);
  for (let offset = 0; offset < bytes.length; offset += 64) {
    for (let t = 0; t < 16; t += 1) {
      const i = offset + t * 4;
      W[t] = ((bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3]) >>> 0;
    }
    for (let t = 16; t < 64; t += 1) {
      const s0 = rotr(W[t - 15], 7) ^ rotr(W[t - 15], 18) ^ (W[t - 15] >>> 3);
      const s1 = rotr(W[t - 2], 17) ^ rotr(W[t - 2], 19) ^ (W[t - 2] >>> 10);
      W[t] = (W[t - 16] + s0 + W[t - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let t = 0; t < 64; t += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[t] + W[t]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  const out = [];
  for (const word of H) out.push((word >>> 24) & 255, (word >>> 16) & 255, (word >>> 8) & 255, word & 255);
  return out;
}

function hmacSha256Hex(keyText, messageText) {
  let key = utf8Bytes(keyText);
  if (key.length > 64) key = sha256Bytes(key);
  while (key.length < 64) key.push(0);
  const inner = sha256Bytes(key.map((b) => b ^ 0x36).concat(utf8Bytes(messageText)));
  const outer = sha256Bytes(key.map((b) => b ^ 0x5c).concat(inner));
  return outer.map((b) => b.toString(16).padStart(2, '0')).join('');
}

function constantTimeEqual(left, right) {
  if (left.length !== right.length) return false;
  let mismatch = 0;
  for (let i = 0; i < left.length; i += 1) mismatch |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return mismatch === 0;
}

const secret = String($('Resolve Business').first().json.chatwoot_bot_webhook_secret || '');
const headers = $('Webhook').first().json.headers || {};
const rawBody = String($('CAPTURE_RAW_BODY').first().json.rawBody || '');
const signature = String(headers['x-chatwoot-signature'] || '');
const timestamp = String(headers['x-chatwoot-timestamp'] || '');

let signatureStatus;
if (!secret) signatureStatus = 'no_secret';
else if (!signature || !timestamp) signatureStatus = 'missing_headers';
else if (!rawBody) signatureStatus = 'no_raw_body';
else signatureStatus = constantTimeEqual('sha256=' + hmacSha256Hex(secret, timestamp + '.' + rawBody), signature) ? 'valid' : 'invalid';

const skew = Math.abs(Date.now() / 1000 - Number(timestamp || 0));
const stale = !Number.isFinite(skew) || skew > MAX_SKEW_SECONDS;

if (ENFORCE && (signatureStatus !== 'valid' || stale)) {
  throw new Error('Webhook del bot con firma no válida (' + signatureStatus + (stale ? ', timestamp fuera de ventana' : '') + ').');
}

return [{ json: { ...$input.first().json, signature_status: signatureStatus, signature_timestamp_stale: stale } }];
`;
