// Amazon SNS message signature verification (Deno, no external deps).
//
// Replaces Resend's Svix-signed webhooks for delivery events (bounce,
// complaint, delivery). SES publishes delivery events to an SNS topic, which
// POSTs a JSON envelope to this endpoint over HTTPS. Unlike Svix, SNS signs
// with RSA against a certificate it serves over HTTPS at a URL it includes
// in the message — so verification means: (1) trust only a SigningCertURL on
// AWS's own SNS host for the expected region, (2) fetch that cert, (3)
// extract its RSA public key, (4) verify the signature over the exact
// field/value string AWS defines for the message's `Type`.
//
// IMPORTANT — this has NOT been exercised against a real AWS SNS message yet
// (no SNS topic/subscription exists in this account as of this migration;
// that's a Fase 3 remote-config step). The algorithm below follows AWS's
// published spec exactly (see links in each function), but a hand-rolled
// X.509/DER parser is exactly the kind of code that can be subtly wrong in a
// way unit tests with synthetic certs won't catch. Before this gates any
// real production webhook, send a real "Subscription Confirmation" and a
// real test notification from the SNS console and confirm both verify.
//
// AWS docs:
// - Message format & string-to-sign: https://docs.aws.amazon.com/sns/latest/dg/sns-verify-signature-of-message.html
// - SES event structure: https://docs.aws.amazon.com/ses/latest/dg/notification-contents.html

export interface SnsEnvelope {
    Type: "Notification" | "SubscriptionConfirmation" | "UnsubscribeConfirmation" | string;
    MessageId: string;
    TopicArn: string;
    Subject?: string;
    Message: string;
    Timestamp: string;
    SignatureVersion: string;
    Signature: string;
    SigningCertURL: string;
    SubscribeURL?: string;
    Token?: string;
    UnsubscribeURL?: string;
}

/** Allowed hosts for SigningCertURL/SubscribeURL — rejects anything not actually served by AWS SNS. */
const SNS_HOST_PATTERN = /^sns\.[a-z0-9-]+\.amazonaws\.com$/i;

function assertTrustedSnsHost(urlString: string, label: string): URL {
    const url = new URL(urlString);
    if (url.protocol !== "https:" || !SNS_HOST_PATTERN.test(url.hostname)) {
        throw new Error(`${label} no apunta a un host de SNS confiable: ${url.hostname}`);
    }
    return url;
}

/** Parses the raw POST body as an SNS envelope. Throws if required fields are missing. */
export function parseSnsEnvelope(rawBody: string): SnsEnvelope {
    const parsed = JSON.parse(rawBody) as Partial<SnsEnvelope>;
    const required: (keyof SnsEnvelope)[] = ["Type", "MessageId", "TopicArn", "Message", "Timestamp", "SignatureVersion", "Signature", "SigningCertURL"];
    for (const key of required) {
        if (!parsed[key]) throw new Error(`Mensaje SNS inválido: falta el campo ${key}.`);
    }
    return parsed as SnsEnvelope;
}

/** AWS's exact field order per message Type — see "Verify the message signature" in the SNS docs. */
function buildStringToSign(envelope: SnsEnvelope): string {
    const pairs: Array<[string, string | undefined]> = envelope.Type === "SubscriptionConfirmation" || envelope.Type === "UnsubscribeConfirmation"
        ? [
            ["Message", envelope.Message],
            ["MessageId", envelope.MessageId],
            ["SubscribeURL", envelope.SubscribeURL],
            ["Timestamp", envelope.Timestamp],
            ["Token", envelope.Token],
            ["TopicArn", envelope.TopicArn],
            ["Type", envelope.Type],
        ]
        : [
            ["Message", envelope.Message],
            ["MessageId", envelope.MessageId],
            ...(envelope.Subject !== undefined ? ([["Subject", envelope.Subject]] as Array<[string, string]>) : []),
            ["Timestamp", envelope.Timestamp],
            ["TopicArn", envelope.TopicArn],
            ["Type", envelope.Type],
        ];
    return pairs.map(([key, value]) => `${key}\n${value ?? ""}\n`).join("");
}

function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
    const binary = atob(base64.replace(/\s+/g, ""));
    const bytes = new Uint8Array(binary.length) as Uint8Array<ArrayBuffer>;
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
}

interface DerNode {
    tag: number;
    /** Offset of the tag byte itself (start of this TLV, not its content). */
    start: number;
    contentStart: number;
    end: number;
}

function readDerTlv(buf: Uint8Array, offset: number): DerNode {
    const tag = buf[offset];
    const lengthByte = buf[offset + 1];
    let length: number;
    let lengthOfLength = 0;
    if (lengthByte & 0x80) {
        lengthOfLength = lengthByte & 0x7f;
        length = 0;
        for (let i = 0; i < lengthOfLength; i++) length = (length << 8) | buf[offset + 2 + i];
    } else {
        length = lengthByte;
    }
    const contentStart = offset + 2 + lengthOfLength;
    return { tag, start: offset, contentStart, end: contentStart + length };
}

function readDerChildren(buf: Uint8Array, node: DerNode): DerNode[] {
    const children: DerNode[] = [];
    let cursor = node.contentStart;
    while (cursor < node.end) {
        const child = readDerTlv(buf, cursor);
        children.push(child);
        cursor = child.end;
    }
    return children;
}

/**
 * Extracts the `SubjectPublicKeyInfo` DER block from a PEM-encoded X.509
 * certificate — the slice that `crypto.subtle.importKey("spki", ...)`
 * expects. Certificate ::= SEQUENCE { tbsCertificate, signatureAlgorithm,
 * signatureValue }; tbsCertificate's children are, in order: an OPTIONAL
 * `[0] version` (tag 0xA0, only present on v3 certs, which is what AWS
 * issues), serialNumber, signature AlgorithmIdentifier, issuer, validity,
 * subject, subjectPublicKeyInfo, …(optional extensions). So
 * subjectPublicKeyInfo is always the 7th child if version is present
 * (index 6), or the 6th (index 5) if not.
 */
function extractSpkiFromPemCertificate(pem: string): Uint8Array<ArrayBuffer> {
    const base64 = pem
        .replace(/-----BEGIN CERTIFICATE-----/, "")
        .replace(/-----END CERTIFICATE-----/, "")
        .trim();
    const der = base64ToBytes(base64);
    const certificate = readDerTlv(der, 0);
    if (certificate.tag !== 0x30) throw new Error("Certificado SNS inválido: no empieza con una SEQUENCE DER.");
    const tbsCertificate = readDerTlv(der, certificate.contentStart);
    const tbsChildren = readDerChildren(der, tbsCertificate);
    const hasVersion = tbsChildren[0]?.tag === 0xa0;
    const spkiIndex = hasVersion ? 6 : 5;
    const spkiNode = tbsChildren[spkiIndex];
    if (!spkiNode || spkiNode.tag !== 0x30) throw new Error("No se pudo ubicar subjectPublicKeyInfo en el certificado SNS.");
    return der.subarray(spkiNode.start, spkiNode.end) as Uint8Array<ArrayBuffer>;
}

/** In-memory cache so a burst of events doesn't refetch the same cert repeatedly. Keyed by URL; no TTL, matching the certificate's own effective immutability. */
const certKeyCache = new Map<string, Promise<CryptoKey>>();

async function importSnsPublicKey(signingCertUrl: string, hashName: "SHA-1" | "SHA-256"): Promise<CryptoKey> {
    const cacheKey = `${signingCertUrl}#${hashName}`;
    const cached = certKeyCache.get(cacheKey);
    if (cached) return cached;
    const promise = (async () => {
        const response = await fetch(signingCertUrl, { signal: AbortSignal.timeout(10_000) });
        if (!response.ok) throw new Error(`No se pudo descargar el certificado de firma SNS (HTTP ${response.status}).`);
        const pem = await response.text();
        const spki = extractSpkiFromPemCertificate(pem);
        return crypto.subtle.importKey("spki", spki, { name: "RSASSA-PKCS1-v1_5", hash: { name: hashName } }, false, ["verify"]);
    })();
    certKeyCache.set(cacheKey, promise);
    return promise;
}

/**
 * Verifies an SNS envelope's signature end-to-end: trusted host, real cert,
 * real RSA verification over AWS's documented string-to-sign. Returns the
 * parsed envelope only when the signature actually checks out — callers
 * should treat any thrown error as "reject the webhook" (matching the
 * fail-closed behavior the old Svix check had).
 */
export async function verifySnsEnvelope(rawBody: string): Promise<SnsEnvelope> {
    const envelope = parseSnsEnvelope(rawBody);
    assertTrustedSnsHost(envelope.SigningCertURL, "SigningCertURL");
    if (envelope.SubscribeURL) assertTrustedSnsHost(envelope.SubscribeURL, "SubscribeURL");

    const hashName = envelope.SignatureVersion === "2" ? "SHA-256" : "SHA-1";
    const key = await importSnsPublicKey(envelope.SigningCertURL, hashName);
    const stringToSign = buildStringToSign(envelope);
    const signatureBytes = base64ToBytes(envelope.Signature);
    const ok = await crypto.subtle.verify(
        "RSASSA-PKCS1-v1_5",
        key,
        signatureBytes,
        new TextEncoder().encode(stringToSign),
    );
    if (!ok) throw new Error("Firma SNS inválida.");
    return envelope;
}

/**
 * SES event notification payload (the JSON inside `Message` once the
 * envelope is verified). Only the fields this product reads — SES sends
 * more. See "Contents of Amazon SES event notifications" (linked above).
 */
export interface SesEventMessage {
    eventType: "Send" | "Delivery" | "Bounce" | "Complaint" | "Reject" | "DeliveryDelay" | "Open" | "Click" | "Rendering Failure" | string;
    mail: {
        messageId: string;
        timestamp: string;
        destination: string[];
    };
    bounce?: { bounceType: string; bounceSubType: string };
    complaint?: { complaintFeedbackType?: string };
    delivery?: { timestamp: string; recipients: string[] };
}

export function parseSesEventMessage(messageJson: string): SesEventMessage {
    return JSON.parse(messageJson) as SesEventMessage;
}
